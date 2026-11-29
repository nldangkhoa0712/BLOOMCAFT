import { createSign, generateKeyPairSync } from 'node:crypto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApiError } from '../../src/utils/api-error';

const GOOGLE_CLIENT_ID = 'test-client-id.apps.googleusercontent.com';
process.env.GOOGLE_CLIENT_ID = GOOGLE_CLIENT_ID;

const repository = vi.hoisted(() => ({
    findUserForLogin: vi.fn(),
    findLatestOtpCreatedAt: vi.fn(),
    createOtp: vi.fn(),
    findActiveOtp: vi.fn(),
    incrementOtpAttempts: vi.fn(),
    resetPasswordWithOtp: vi.fn(),
    findUserBySocialAccount: vi.fn(),
    findUserById: vi.fn(),
    linkSocialAccount: vi.fn(),
    createSocialCustomer: vi.fn(),
    completeLogin: vi.fn(),
}));

vi.mock('../../src/modules/identity/identity.repository', () => repository);
vi.mock('../../src/configs/db', () => ({ db: {}, pool: { end: () => Promise.resolve() } }));

const service = await import('../../src/modules/identity/identity.service');
const otpRules = await import('../../src/modules/identity/identity.otp');
const google = await import('../../src/modules/identity/identity.google');
const { setMailerForTests } = await import('../../src/utils/mailer');
const { resetPasswordSchema, forgotPasswordSchema, googleLoginSchema } = await import(
    '../../src/modules/identity/identity.schema'
);

const userId = 'b75659a2-2a83-47a5-93ad-37ebfd2224cf';
const baseUser = {
    id: userId,
    email: 'khach@bloomcraft.local',
    passwordHash: 'x',
    fullName: 'Khách Hàng',
    phone: null,
    avatarUrl: null,
    status: 'ACTIVE',
    roles: ['CUSTOMER'],
};

async function rejection(promise: Promise<unknown>): Promise<ApiError> {
    try {
        await promise;
    } catch (error) {
        return error as ApiError;
    }
    throw new Error('Mong đợi promise bị reject');
}

const sent: Array<{ to: string; subject: string; text: string }> = [];

beforeEach(() => {
    vi.resetAllMocks();
    sent.length = 0;
    setMailerForTests(async (message) => {
        sent.push(message);
    });
    repository.findUserForLogin.mockResolvedValue(baseUser);
    repository.findLatestOtpCreatedAt.mockResolvedValue(null);
    repository.createOtp.mockResolvedValue(undefined);
    repository.completeLogin.mockResolvedValue(undefined);
    google.resetGoogleCertsCacheForTests();
});

describe('quy tắc OTP', () => {
    it('sinh 6 chữ số, giữ số 0 đầu', () => {
        expect(otpRules.generateOtp(() => 7)).toBe('000007');
        expect(otpRules.generateOtp(() => 123456)).toBe('123456');
    });

    it('băm gắn với người dùng và so khớp đúng', () => {
        const hash = otpRules.hashOtp(userId, '123456');

        expect(otpRules.otpMatches(userId, '123456', hash)).toBe(true);
        expect(otpRules.otpMatches(userId, '654321', hash)).toBe(false);
        expect(otpRules.otpMatches('khac', '123456', hash)).toBe(false);
        expect(hash).not.toContain('123456');
    });

    it('chặn gửi lại trong 60 giây', () => {
        const now = new Date('2026-11-29T10:00:00Z');
        expect(otpRules.isWithinResendCooldown('2026-11-29T09:59:30Z', now)).toBe(true);
        expect(otpRules.isWithinResendCooldown('2026-11-29T09:58:30Z', now)).toBe(false);
    });
});

describe('validate đầu vào', () => {
    it('OTP phải đủ 6 chữ số và mật khẩu mới theo policy', () => {
        const valid = { email: 'A@B.co', otp: '123456', newPassword: 'Valid@Test123' };
        expect(resetPasswordSchema.parse(valid).email).toBe('a@b.co');
        expect(resetPasswordSchema.safeParse({ ...valid, otp: '12345' }).success).toBe(false);
        expect(resetPasswordSchema.safeParse({ ...valid, otp: 'abcdef' }).success).toBe(false);
        expect(resetPasswordSchema.safeParse({ ...valid, newPassword: 'yeu' }).success).toBe(false);
        expect(forgotPasswordSchema.safeParse({ email: 'khong-phai-email' }).success).toBe(false);
        expect(googleLoginSchema.safeParse({ idToken: 'ngan' }).success).toBe(false);
    });
});

describe('forgotPassword', () => {
    it('lưu OTP dạng băm và gửi mã qua email', async () => {
        await service.forgotPassword({ email: baseUser.email });

        expect(repository.createOtp).toHaveBeenCalledTimes(1);
        const [id, hash] = repository.createOtp.mock.calls[0]!;
        expect(id).toBe(userId);
        expect(hash).toMatch(/^[0-9a-f]{64}$/);

        expect(sent).toHaveLength(1);
        const code = /: (\d{6})/.exec(sent[0]!.text)![1]!;
        expect(otpRules.otpMatches(userId, code, hash as string)).toBe(true);
        expect(hash).not.toContain(code);
    });

    it('không lộ email có tồn tại hay không: email lạ và tài khoản khoá đều im lặng', async () => {
        repository.findUserForLogin.mockResolvedValueOnce(null);
        await expect(service.forgotPassword({ email: 'la@x.co' })).resolves.toBeUndefined();

        repository.findUserForLogin.mockResolvedValueOnce({ ...baseUser, status: 'BLOCKED' });
        await expect(service.forgotPassword({ email: baseUser.email })).resolves.toBeUndefined();

        expect(repository.createOtp).not.toHaveBeenCalled();
        expect(sent).toHaveLength(0);
    });

    it('bỏ qua yêu cầu gửi lại trong vòng 60 giây', async () => {
        repository.findLatestOtpCreatedAt.mockResolvedValue(new Date().toISOString());

        await service.forgotPassword({ email: baseUser.email });

        expect(repository.createOtp).not.toHaveBeenCalled();
        expect(sent).toHaveLength(0);
    });

    it('lỗi gửi mail không làm lộ lỗi ra ngoài', async () => {
        setMailerForTests(async () => {
            throw new Error('SMTP down');
        });
        vi.spyOn(console, 'error').mockImplementation(() => undefined);

        await expect(service.forgotPassword({ email: baseUser.email })).resolves.toBeUndefined();
    });
});

describe('resetPassword', () => {
    const input = { email: baseUser.email, otp: '123456', newPassword: 'Valid@Test123' };
    const activeOtp = () => ({ id: 'otp-1', codeHash: otpRules.hashOtp(userId, '123456'), attempts: 0 });

    it('đúng OTP thì đổi mật khẩu bằng bản băm bcrypt, không lưu mật khẩu thô', async () => {
        repository.findActiveOtp.mockResolvedValue(activeOtp());
        repository.resetPasswordWithOtp.mockResolvedValue(true);

        await service.resetPassword(input);

        const [uid, otpId, passwordHash] = repository.resetPasswordWithOtp.mock.calls[0]!;
        expect(uid).toBe(userId);
        expect(otpId).toBe('otp-1');
        expect(passwordHash).toMatch(/^\$2[aby]\$/);
        expect(passwordHash).not.toContain('Valid@Test123');
    });

    it('sai OTP: tăng số lần thử và trả lỗi chung', async () => {
        repository.findActiveOtp.mockResolvedValue(activeOtp());

        const error = await rejection(service.resetPassword({ ...input, otp: '000000' }));

        expect(error).toMatchObject({ statusCode: 400, code: 'INVALID_OTP' });
        expect(repository.incrementOtpAttempts).toHaveBeenCalledWith('otp-1');
        expect(repository.resetPasswordWithOtp).not.toHaveBeenCalled();
    });

    it('khoá OTP sau 5 lần sai, kể cả khi lần này nhập đúng', async () => {
        repository.findActiveOtp.mockResolvedValue({ ...activeOtp(), attempts: 5 });

        expect(await rejection(service.resetPassword(input))).toMatchObject({ code: 'INVALID_OTP' });
        expect(repository.resetPasswordWithOtp).not.toHaveBeenCalled();
    });

    it('không có OTP hoặc email lạ cùng trả một lỗi', async () => {
        repository.findActiveOtp.mockResolvedValue(null);
        const noOtp = await rejection(service.resetPassword(input));

        repository.findUserForLogin.mockResolvedValue(null);
        const noUser = await rejection(service.resetPassword(input));

        expect(noOtp.message).toBe(noUser.message);
        expect(noOtp.code).toBe('INVALID_OTP');
    });

    it('OTP bị dùng ở request song song thì từ chối', async () => {
        repository.findActiveOtp.mockResolvedValue(activeOtp());
        repository.resetPasswordWithOtp.mockResolvedValue(false);

        expect(await rejection(service.resetPassword(input))).toMatchObject({ code: 'INVALID_OTP' });
    });
});

/* --------------------------------- Google --------------------------------- */

const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const jwk = { ...publicKey.export({ format: 'jwk' }), kid: 'key-1', alg: 'RS256', use: 'sig' };

const b64 = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');

function signedToken(payloadOverrides: Record<string, unknown> = {}, header: Record<string, unknown> = {}): string {
    const nowSeconds = Math.floor(Date.now() / 1000);
    const head = b64({ alg: 'RS256', kid: 'key-1', typ: 'JWT', ...header });
    const body = b64({
        iss: 'https://accounts.google.com',
        aud: GOOGLE_CLIENT_ID,
        sub: 'google-sub-1',
        email: 'Khach@BloomCraft.local',
        email_verified: true,
        name: 'Khách Google',
        picture: 'https://example.com/a.png',
        exp: nowSeconds + 3600,
        ...payloadOverrides,
    });
    const signature = createSign('RSA-SHA256').update(`${head}.${body}`).sign(privateKey).toString('base64url');
    return `${head}.${body}.${signature}`;
}

function stubGoogleCerts() {
    const fetchMock = vi.fn(async () => ({ ok: true, json: async () => ({ keys: [jwk] }) }));
    vi.stubGlobal('fetch', fetchMock);
    return fetchMock;
}

describe('verifyGoogleIdToken', () => {
    beforeEach(() => {
        stubGoogleCerts();
    });

    it('chấp nhận token hợp lệ và chuẩn hoá email', async () => {
        const profile = await google.verifyGoogleIdToken(signedToken(), GOOGLE_CLIENT_ID);

        expect(profile).toEqual({
            sub: 'google-sub-1',
            email: 'khach@bloomcraft.local',
            name: 'Khách Google',
            picture: 'https://example.com/a.png',
        });
    });

    it.each([
        ['sai Client ID (aud)', { aud: 'client-khac' }],
        ['sai nơi phát hành', { iss: 'https://evil.example.com' }],
        ['đã hết hạn', { exp: Math.floor(Date.now() / 1000) - 10 }],
        ['thiếu sub', { sub: '' }],
    ])('từ chối token %s', async (_name, overrides) => {
        expect(await rejection(google.verifyGoogleIdToken(signedToken(overrides), GOOGLE_CLIENT_ID))).toMatchObject({
            statusCode: 401,
            code: 'INVALID_GOOGLE_TOKEN',
        });
    });

    it('từ chối email chưa được Google xác minh', async () => {
        const error = await rejection(
            google.verifyGoogleIdToken(signedToken({ email_verified: false }), GOOGLE_CLIENT_ID),
        );

        expect(error).toMatchObject({ code: 'GOOGLE_EMAIL_NOT_VERIFIED' });
    });

    it('từ chối chữ ký bị sửa và token sai cấu trúc', async () => {
        const [head, , signature] = signedToken().split('.') as [string, string, string];
        const forged = `${head}.${b64({ iss: 'accounts.google.com', aud: GOOGLE_CLIENT_ID, sub: 'x', email: 'a@b.co', email_verified: true, exp: 9999999999 })}.${signature}`;

        expect(await rejection(google.verifyGoogleIdToken(forged, GOOGLE_CLIENT_ID))).toMatchObject({ code: 'INVALID_GOOGLE_TOKEN' });
        expect(await rejection(google.verifyGoogleIdToken('khong.phai', GOOGLE_CLIENT_ID))).toMatchObject({ code: 'INVALID_GOOGLE_TOKEN' });
    });

    it('từ chối thuật toán không phải RS256 (chống tấn công alg=none)', async () => {
        const token = signedToken({}, { alg: 'none' });

        expect(await rejection(google.verifyGoogleIdToken(token, GOOGLE_CLIENT_ID))).toMatchObject({ code: 'INVALID_GOOGLE_TOKEN' });
    });

    it('tải lại khoá một lần khi gặp kid lạ rồi từ chối', async () => {
        const fetchMock = stubGoogleCerts();

        await rejection(google.verifyGoogleIdToken(signedToken({}, { kid: 'key-la' }), GOOGLE_CLIENT_ID));

        expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    it('báo 502 khi không tải được khoá của Google', async () => {
        vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('offline'); }));

        expect(await rejection(google.verifyGoogleIdToken(signedToken(), GOOGLE_CLIENT_ID))).toMatchObject({
            statusCode: 502,
            code: 'GOOGLE_UNAVAILABLE',
        });
    });
});

describe('loginWithGoogle', () => {
    const input = () => ({ idToken: signedToken(), rememberMe: false });

    beforeEach(() => {
        stubGoogleCerts();
        repository.findUserBySocialAccount.mockResolvedValue(null);
        repository.findUserForLogin.mockResolvedValue(null);
    });

    it('đăng nhập tài khoản đã liên kết Google', async () => {
        repository.findUserBySocialAccount.mockResolvedValue(baseUser);

        const result = await service.loginWithGoogle(input());

        expect(result.profile.id).toBe(userId);
        expect(repository.linkSocialAccount).not.toHaveBeenCalled();
        expect(repository.createSocialCustomer).not.toHaveBeenCalled();
    });

    it('trùng email với tài khoản sẵn có thì liên kết thay vì tạo mới', async () => {
        repository.findUserForLogin.mockResolvedValue(baseUser);

        await service.loginWithGoogle(input());

        expect(repository.linkSocialAccount).toHaveBeenCalledWith(userId, 'GOOGLE', 'google-sub-1', 'khach@bloomcraft.local');
        expect(repository.createSocialCustomer).not.toHaveBeenCalled();
    });

    it('email mới thì tạo khách hàng với mật khẩu ngẫu nhiên đã băm', async () => {
        repository.createSocialCustomer.mockResolvedValue(userId);
        repository.findUserById.mockResolvedValue(baseUser);

        await service.loginWithGoogle(input());

        const created = repository.createSocialCustomer.mock.calls[0]![0];
        expect(created).toMatchObject({ email: 'khach@bloomcraft.local', fullName: 'Khách Google', providerUserId: 'google-sub-1' });
        expect(created.passwordHash).toMatch(/^\$2[aby]\$/);
    });

    it('từ chối tài khoản bị khoá', async () => {
        repository.findUserBySocialAccount.mockResolvedValue({ ...baseUser, status: 'BLOCKED' });

        expect(await rejection(service.loginWithGoogle(input()))).toMatchObject({ statusCode: 403, code: 'ACCOUNT_NOT_ACTIVE' });
        expect(repository.completeLogin).not.toHaveBeenCalled();
    });

    it('từ chối token Google không hợp lệ và không tạo gì', async () => {
        const error = await rejection(service.loginWithGoogle({ idToken: signedToken({ aud: 'khac' }), rememberMe: false }));

        expect(error).toMatchObject({ code: 'INVALID_GOOGLE_TOKEN' });
        expect(repository.createSocialCustomer).not.toHaveBeenCalled();
    });
});
