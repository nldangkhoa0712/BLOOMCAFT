import express from 'express';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const database = vi.hoisted(() => ({ rows: [] as unknown[] }));

vi.mock('../../src/configs/db', () => {
    const chain = {
        from: () => chain,
        where: () => chain,
        limit: () => Promise.resolve(database.rows),
    };
    return { db: { select: () => chain }, pool: { end: () => Promise.resolve() } };
});

const { authenticate, authorizeRoles } = await import('../../src/middlewares/auth.middleware');
const { errorHandler } = await import('../../src/middlewares/error.middleware');
const { signAccessToken } = await import('../../src/utils/jwt');
const { default: app } = await import('../../src/app');

const userId = 'b75659a2-2a83-47a5-93ad-37ebfd2224cf';

function createProtectedApp() {
    const testApp = express();
    testApp.get('/admin-only', authenticate, authorizeRoles('ADMIN'), (_request, response) => {
        response.status(200).json({ success: true });
    });
    testApp.use(errorHandler);
    return testApp;
}

describe('bảo vệ API bằng JWT và role', () => {
    const protectedApp = createProtectedApp();

    beforeEach(() => {
        database.rows = [{ id: userId, status: 'ACTIVE' }];
    });

    it('trả 401 khi thiếu access token', async () => {
        const response = await request(protectedApp).get('/admin-only');

        expect(response.status).toBe(401);
        expect(response.body.error.code).toBe('AUTHENTICATION_REQUIRED');
    });

    it('trả 401 khi access token không hợp lệ', async () => {
        const response = await request(protectedApp)
            .get('/admin-only')
            .set('Authorization', 'Bearer khong-phai-jwt');

        expect(response.status).toBe(401);
        expect(response.body.error.code).toBe('INVALID_ACCESS_TOKEN');
    });

    it('trả 403 khi CUSTOMER gọi route dành cho ADMIN', async () => {
        const token = signAccessToken({ sub: userId, roles: ['CUSTOMER'] });
        const response = await request(protectedApp)
            .get('/admin-only')
            .set('Authorization', `Bearer ${token}`);

        expect(response.status).toBe(403);
        expect(response.body.error.code).toBe('FORBIDDEN');
    });

    it('cho phép ADMIN truy cập', async () => {
        const token = signAccessToken({ sub: userId, roles: ['ADMIN'] });
        const response = await request(protectedApp)
            .get('/admin-only')
            .set('Authorization', `Bearer ${token}`);

        expect(response.status).toBe(200);
    });

    it('trả 403 khi tài khoản không còn ACTIVE dù token hợp lệ', async () => {
        database.rows = [{ id: userId, status: 'BLOCKED' }];
        const token = signAccessToken({ sub: userId, roles: ['ADMIN'] });
        const response = await request(protectedApp)
            .get('/admin-only')
            .set('Authorization', `Bearer ${token}`);

        expect(response.status).toBe(403);
        expect(response.body.error.code).toBe('ACCOUNT_NOT_ACTIVE');
    });

    it('API profile thật trả 401 khi thiếu token', async () => {
        const response = await request(app).get('/api/v1/identity/profile');

        expect(response.status).toBe(401);
        expect(response.body).toMatchObject({ success: false, error: { code: 'AUTHENTICATION_REQUIRED' } });
    });
});
