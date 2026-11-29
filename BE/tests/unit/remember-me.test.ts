import request from 'supertest';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const repository = vi.hoisted(() => ({
    findUserForLogin: vi.fn(),
    completeLogin: vi.fn(),
    rotateRefreshToken: vi.fn(),
}));

vi.mock('../../src/modules/identity/identity.repository', () => repository);
vi.mock('../../src/configs/db', () => ({ db: {}, pool: { end: () => Promise.resolve() } }));

const { default: app } = await import('../../src/app');
const { hashPassword } = await import('../../src/utils/hash-password');
const { isPersistentLifetime } = await import('../../src/modules/identity/identity.service');
const { loginSchema } = await import('../../src/modules/identity/identity.schema');

const HOUR_MS = 60 * 60 * 1000;
const password = 'Valid@Test123';
const userId = 'b75659a2-2a83-47a5-93ad-37ebfd2224cf';

let passwordHash = '';

beforeAll(async () => {
    passwordHash = await hashPassword(password);
});

beforeEach(() => {
    vi.resetAllMocks();
    repository.findUserForLogin.mockResolvedValue({
        id: userId,
        email: 'a@bloomcraft.local',
        passwordHash,
        fullName: 'Người dùng',
        phone: null,
        avatarUrl: null,
        status: 'ACTIVE',
        roles: ['CUSTOMER'],
    });
    repository.completeLogin.mockResolvedValue(undefined);
});

const login = (body: Record<string, unknown>) =>
    request(app)
        .post('/api/v1/identity/login')
        .send({ email: 'a@bloomcraft.local', password, ...body });

const refreshCookie = (response: request.Response): string => {
    const cookies = response.headers['set-cookie'] as unknown as string[] | undefined;
    return cookies?.find((cookie) => cookie.startsWith('refreshToken=')) ?? '';
};

describe('Ghi nhớ đăng nhập (Remember Me)', () => {
    it('mặc định không ghi nhớ: cookie phiên, token chỉ sống vài giờ', async () => {
        const before = Date.now();
        const response = await login({});

        expect(response.status).toBe(200);
        const cookie = refreshCookie(response);
        expect(cookie).toContain('HttpOnly');
        expect(cookie).not.toMatch(/Max-Age|Expires/i);

        const expiresAt = Date.parse(repository.completeLogin.mock.calls[0]![2] as string);
        expect(expiresAt - before).toBeLessThanOrEqual(24 * HOUR_MS + 5_000);
        expect(expiresAt - before).toBeGreaterThan(23 * HOUR_MS);
    });

    it('chọn ghi nhớ: cookie có Max-Age 30 ngày và token sống 30 ngày', async () => {
        const before = Date.now();
        const response = await login({ rememberMe: true });

        expect(response.status).toBe(200);
        expect(refreshCookie(response)).toMatch(/Max-Age=2592000/);

        const expiresAt = Date.parse(repository.completeLogin.mock.calls[0]![2] as string);
        expect(expiresAt - before).toBeGreaterThan(29 * 24 * HOUR_MS);
    });

    it('từ chối rememberMe không phải boolean', () => {
        expect(loginSchema.safeParse({ email: 'a@b.co', password, rememberMe: 'yes' }).success).toBe(false);
        expect(loginSchema.parse({ email: 'a@b.co', password }).rememberMe).toBe(false);
    });

    it('làm mới giữ nguyên loại phiên của token cũ', async () => {
        repository.rotateRefreshToken.mockImplementation(
            async (_current: string, _next: string, resolve: (ms: number) => { expiresAt: string; persistent: boolean }) => ({
                userId,
                roles: ['CUSTOMER'],
                ...resolve(30 * 24 * HOUR_MS),
            }),
        );

        const response = await request(app).post('/api/v1/identity/refresh').set('Cookie', 'refreshToken=abc');

        expect(response.status).toBe(200);
        expect(refreshCookie(response)).toMatch(/Max-Age=2592000/);
    });

    it('làm mới phiên thường vẫn là cookie phiên', async () => {
        repository.rotateRefreshToken.mockImplementation(
            async (_current: string, _next: string, resolve: (ms: number) => { expiresAt: string; persistent: boolean }) => ({
                userId,
                roles: ['CUSTOMER'],
                ...resolve(24 * HOUR_MS),
            }),
        );

        const response = await request(app).post('/api/v1/identity/refresh').set('Cookie', 'refreshToken=abc');

        expect(response.status).toBe(200);
        expect(refreshCookie(response)).not.toMatch(/Max-Age|Expires/i);
    });

    it('phân loại phiên theo thời hạn sống của token', () => {
        expect(isPersistentLifetime(24 * HOUR_MS)).toBe(false);
        expect(isPersistentLifetime(30 * 24 * HOUR_MS)).toBe(true);
    });
});
