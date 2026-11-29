import { randomBytes } from 'node:crypto';
import { getEnv } from '../../configs/env';
import { ApiError } from '../../utils/api-error';
import { hashPassword, verifyPassword } from '../../utils/hash-password';
import { signAccessToken } from '../../utils/jwt';
import { sendMail } from '../../utils/mailer';
import { generateRefreshToken, hashRefreshToken } from '../../utils/refresh-token';
import { verifyGoogleIdToken } from './identity.google';
import { OTP_MAX_ATTEMPTS, generateOtp, hashOtp, isWithinResendCooldown, otpEmail, otpExpiresAt, otpMatches } from './identity.otp';
import * as repository from './identity.repository';
import type {
    ForgotPasswordInput,
    GoogleLoginInput,
    LoginInput,
    RegisterInput,
    ResetPasswordInput,
    UpdateProfileInput,
} from './identity.schema';

const DUMMY_PASSWORD_HASH = '$2b$12$v3Y92JYsDHC3HGtrC6PrTux0AU5NTgFukQ1QEGQ8Z6q9kVj0jXl9K';

const HOUR_MS = 60 * 60 * 1000;

/** Phiên ghi nhớ sống nhiều ngày, phiên thường chỉ vài giờ. */
function refreshTokenExpiresAt(persistent: boolean, now: Date = new Date()): string {
    const env = getEnv();
    const ttlMs = persistent ? env.REFRESH_TOKEN_TTL_DAYS * 24 * HOUR_MS : env.REFRESH_SESSION_TTL_HOURS * HOUR_MS;
    return new Date(now.getTime() + ttlMs).toISOString();
}

/**
 * Khi làm mới, giữ nguyên loại phiên của token cũ: token sống lâu hơn thời hạn phiên thường thì là phiên ghi nhớ.
 * Không cần cột riêng vì mỗi lần làm mới đều đặt lại `expires_at` theo đúng loại phiên.
 */
export function isPersistentLifetime(lifetimeMs: number): boolean {
    return lifetimeMs > getEnv().REFRESH_SESSION_TTL_HOURS * HOUR_MS;
}

function isUniqueViolation(error: unknown): boolean {
    if (typeof error !== 'object' || error === null) return false;
    if ('code' in error && error.code === '23505') return true;
    return 'cause' in error && isUniqueViolation(error.cause);
}

export async function register(input: RegisterInput): Promise<void> {
    const passwordHash = await hashPassword(input.password);

    try {
        await repository.createCustomer(input, passwordHash);
    } catch (error) {
        if (isUniqueViolation(error)) {
            throw new ApiError(409, 'EMAIL_ALREADY_EXISTS', 'Email đã được sử dụng');
        }
        throw error;
    }
}

export async function login(input: LoginInput) {
    const user = await repository.findUserForLogin(input.email);
    const passwordMatches = await verifyPassword(input.password, user?.passwordHash ?? DUMMY_PASSWORD_HASH);

    if (!user || !passwordMatches || user.status !== 'ACTIVE') {
        throw new ApiError(401, 'INVALID_CREDENTIALS', 'Email hoặc mật khẩu không chính xác');
    }

    return issueSession(user, input.rememberMe);
}

type SessionUser = NonNullable<Awaited<ReturnType<typeof repository.findUserForLogin>>>;

/** Tạo phiên đăng nhập (access token và refresh token) cho người dùng đã được xác thực. */
async function issueSession(user: SessionUser, persistent: boolean) {
    const refreshToken = generateRefreshToken();
    await repository.completeLogin(user.id, hashRefreshToken(refreshToken), refreshTokenExpiresAt(persistent));

    return {
        accessToken: signAccessToken({ sub: user.id, roles: user.roles }),
        refreshToken,
        persistent,
        profile: {
            id: user.id,
            email: user.email,
            fullName: user.fullName,
            phone: user.phone,
            avatarUrl: user.avatarUrl,
            roles: user.roles,
        },
    };
}

const INVALID_OTP = (): ApiError => new ApiError(400, 'INVALID_OTP', 'Mã OTP không đúng hoặc đã hết hạn');

/**
 * Gửi OTP đặt lại mật khẩu. Luôn trả thành công dù email có tồn tại hay không để không lộ danh sách tài khoản.
 * Gửi lại trong vòng 60 giây bị bỏ qua. Lỗi gửi mail chỉ được ghi log vì cùng lý do.
 */
export async function forgotPassword(input: ForgotPasswordInput): Promise<void> {
    const user = await repository.findUserForLogin(input.email);
    if (!user || user.status !== 'ACTIVE') return;

    const lastCreatedAt = await repository.findLatestOtpCreatedAt(user.id);
    if (lastCreatedAt && isWithinResendCooldown(lastCreatedAt)) return;

    const otp = generateOtp();
    await repository.createOtp(user.id, hashOtp(user.id, otp), otpExpiresAt());

    try {
        await sendMail({ to: user.email, ...otpEmail(user.fullName, otp) });
    } catch (error) {
        console.error('[identity] Không gửi được email OTP', error instanceof Error ? error.message : error);
    }
}

/**
 * Đặt lại mật khẩu bằng OTP. Mọi lý do thất bại đều trả cùng một lỗi. Sai quá 5 lần thì OTP bị khoá,
 * thành công thì OTP bị huỷ và mọi phiên đăng nhập cũ bị thu hồi.
 */
export async function resetPassword(input: ResetPasswordInput): Promise<void> {
    const user = await repository.findUserForLogin(input.email);
    if (!user || user.status !== 'ACTIVE') throw INVALID_OTP();

    const otp = await repository.findActiveOtp(user.id);
    if (!otp || otp.attempts >= OTP_MAX_ATTEMPTS) throw INVALID_OTP();

    if (!otpMatches(user.id, input.otp, otp.codeHash)) {
        await repository.incrementOtpAttempts(otp.id);
        throw INVALID_OTP();
    }

    const consumed = await repository.resetPasswordWithOtp(user.id, otp.id, await hashPassword(input.newPassword));
    if (!consumed) throw INVALID_OTP();
}

/** Đăng nhập bằng Google: tìm theo `sub`, rồi theo email để liên kết, cuối cùng mới tạo tài khoản mới. */
export async function loginWithGoogle(input: GoogleLoginInput) {
    const clientId = getEnv().GOOGLE_CLIENT_ID;
    if (!clientId) throw new ApiError(503, 'GOOGLE_NOT_CONFIGURED', 'Đăng nhập Google chưa được cấu hình');

    const google = await verifyGoogleIdToken(input.idToken, clientId);

    let user = await repository.findUserBySocialAccount('GOOGLE', google.sub);
    if (!user) {
        const existing = await repository.findUserForLogin(google.email);
        if (existing) {
            if (existing.status !== 'ACTIVE') throw accountNotActive();
            await repository.linkSocialAccount(existing.id, 'GOOGLE', google.sub, google.email);
            user = existing;
        } else {
            // Mật khẩu ngẫu nhiên: không ai biết, khách đặt mật khẩu riêng qua "Quên mật khẩu" nếu muốn.
            const passwordHash = await hashPassword(`${randomBytes(24).toString('base64url')}aA1!`);
            try {
                const userId = await repository.createSocialCustomer({
                    email: google.email,
                    fullName: google.name,
                    avatarUrl: google.picture,
                    passwordHash,
                    provider: 'GOOGLE',
                    providerUserId: google.sub,
                });
                user = await repository.findUserById(userId);
            } catch (error) {
                // Hai request đầu tiên đồng thời cùng tạo: lấy tài khoản do request kia vừa tạo.
                if (!isUniqueViolation(error)) throw error;
                user = await repository.findUserBySocialAccount('GOOGLE', google.sub);
            }
        }
    }

    if (!user) throw new ApiError(500, 'USER_CREATION_FAILED', 'Không thể tạo tài khoản');
    if (user.status !== 'ACTIVE') throw accountNotActive();

    return issueSession(user, input.rememberMe);
}

const accountNotActive = (): ApiError => new ApiError(403, 'ACCOUNT_NOT_ACTIVE', 'Tài khoản không có quyền truy cập');

export async function refresh(currentRefreshToken: string) {
    const refreshToken = generateRefreshToken();
    const session = await repository.rotateRefreshToken(
        hashRefreshToken(currentRefreshToken),
        hashRefreshToken(refreshToken),
        (previousLifetimeMs) => {
            const persistent = isPersistentLifetime(previousLifetimeMs);
            return { expiresAt: refreshTokenExpiresAt(persistent), persistent };
        },
    );

    return {
        accessToken: signAccessToken({ sub: session.userId, roles: session.roles }),
        refreshToken,
        persistent: session.persistent,
    };
}

export async function logout(refreshToken: string): Promise<void> {
    const revoked = await repository.revokeRefreshToken(hashRefreshToken(refreshToken));
    if (!revoked) throw new ApiError(401, 'INVALID_REFRESH_TOKEN', 'Refresh token không hợp lệ');
}

export async function getProfile(userId: string) {
    const profile = await repository.findProfileById(userId);
    if (!profile) throw new ApiError(404, 'USER_NOT_FOUND', 'Không tìm thấy người dùng');
    return profile;
}

export async function updateProfile(userId: string, input: UpdateProfileInput) {
    const profile = await repository.updateProfile(userId, input);
    if (!profile) throw new ApiError(404, 'USER_NOT_FOUND', 'Không tìm thấy người dùng');
    return profile;
}
