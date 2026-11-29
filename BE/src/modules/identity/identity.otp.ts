import { createHmac, randomInt, timingSafeEqual } from 'node:crypto';
import { getEnv } from '../../configs/env';

export const OTP_TTL_MS = 10 * 60 * 1000;
export const OTP_MAX_ATTEMPTS = 5;
export const OTP_RESEND_COOLDOWN_MS = 60 * 1000;

/** OTP 6 chữ số, giữ cả số 0 đầu. */
export function generateOtp(pick: (max: number) => number = randomInt): string {
    return String(pick(1_000_000)).padStart(6, '0');
}

/** Băm OTP bằng HMAC gắn với người dùng: OTP trùng giữa hai người cho hai giá trị băm khác nhau. */
export function hashOtp(userId: string, otp: string): string {
    return createHmac('sha256', getEnv().JWT_ACCESS_SECRET).update(`${userId}:${otp}`).digest('hex');
}

export function otpMatches(userId: string, otp: string, expectedHash: string): boolean {
    const actual = Buffer.from(hashOtp(userId, otp), 'hex');
    const expected = Buffer.from(expectedHash, 'hex');
    return actual.length === expected.length && timingSafeEqual(actual, expected);
}

export const otpExpiresAt = (now: Date = new Date()): string => new Date(now.getTime() + OTP_TTL_MS).toISOString();

export const isWithinResendCooldown = (lastCreatedAt: string, now: Date = new Date()): boolean =>
    now.getTime() - Date.parse(lastCreatedAt) < OTP_RESEND_COOLDOWN_MS;

export function otpEmail(fullName: string, otp: string): { subject: string; text: string } {
    return {
        subject: 'Mã OTP đặt lại mật khẩu BloomCraft',
        text: [
            `Xin chào ${fullName},`,
            '',
            `Mã OTP đặt lại mật khẩu của bạn là: ${otp}`,
            `Mã có hiệu lực trong ${OTP_TTL_MS / 60_000} phút và chỉ dùng được một lần.`,
            'Nếu bạn không yêu cầu, hãy bỏ qua email này. Tuyệt đối không chia sẻ mã cho bất kỳ ai.',
            '',
            'BloomCraft',
        ].join('\n'),
    };
}
