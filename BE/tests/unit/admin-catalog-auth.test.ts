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

const { signAccessToken } = await import('../../src/utils/jwt');
const { default: app } = await import('../../src/app');

const userId = 'b75659a2-2a83-47a5-93ad-37ebfd2224cf';
const otherId = '0e1c6d1e-7b7f-4a3c-9f55-2b5cf3a1d001';

type Method = 'get' | 'post' | 'patch' | 'put' | 'delete';

const adminRoutes: Array<[Method, string]> = [
    ['get', '/api/v1/admin/categories'],
    ['post', '/api/v1/admin/categories'],
    ['patch', `/api/v1/admin/categories/${otherId}`],
    ['get', '/api/v1/admin/products'],
    ['post', '/api/v1/admin/products'],
    ['get', `/api/v1/admin/products/${otherId}`],
    ['patch', `/api/v1/admin/products/${otherId}`],
    ['post', `/api/v1/admin/products/${otherId}/images`],
    ['put', `/api/v1/admin/products/${otherId}/images/order`],
    ['patch', `/api/v1/admin/products/${otherId}/images/${userId}`],
    ['delete', `/api/v1/admin/products/${otherId}/images/${userId}`],
    ['get', '/api/v1/admin/banners'],
    ['post', '/api/v1/admin/banners'],
    ['put', '/api/v1/admin/banners/order'],
    ['patch', `/api/v1/admin/banners/${otherId}`],
    ['put', `/api/v1/admin/banners/${otherId}/image`],
    ['delete', `/api/v1/admin/banners/${otherId}`],
];

describe('route Admin Catalog yêu cầu đăng nhập và role ADMIN', () => {
    beforeEach(() => {
        database.rows = [{ id: userId, status: 'ACTIVE' }];
    });

    it.each(adminRoutes)('%s %s trả 401 khi chưa đăng nhập', async (method, path) => {
        const response = await request(app)[method](path);

        expect(response.status).toBe(401);
        expect(response.body.error.code).toBe('AUTHENTICATION_REQUIRED');
    });

    it.each(adminRoutes)('%s %s trả 403 khi là CUSTOMER', async (method, path) => {
        const token = signAccessToken({ sub: userId, roles: ['CUSTOMER'] });
        const response = await request(app)[method](path).set('Authorization', `Bearer ${token}`);

        expect(response.status).toBe(403);
        expect(response.body.error.code).toBe('FORBIDDEN');
    });

    it('ADMIN vượt qua kiểm tra quyền và bị validate dữ liệu (422)', async () => {
        const token = signAccessToken({ sub: userId, roles: ['ADMIN'] });
        const response = await request(app)
            .post('/api/v1/admin/categories')
            .set('Authorization', `Bearer ${token}`)
            .send({});

        expect(response.status).toBe(422);
        expect(response.body.error.code).toBe('VALIDATION_ERROR');
    });

    it('ADMIN gửi param id không phải UUID bị từ chối 422', async () => {
        const token = signAccessToken({ sub: userId, roles: ['ADMIN'] });
        const response = await request(app)
            .get('/api/v1/admin/products/khong-phai-uuid')
            .set('Authorization', `Bearer ${token}`);

        expect(response.status).toBe(422);
    });
});
