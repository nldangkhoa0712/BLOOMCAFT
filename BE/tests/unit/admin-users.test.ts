import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApiError } from '../../src/utils/api-error';

const database = vi.hoisted(() => ({ rows: [] as unknown[] }));
const repository = vi.hoisted(() => ({
    findUsersPage: vi.fn(),
    findUserDetail: vi.fn(),
    changeUserStatus: vi.fn(),
}));

vi.mock('../../src/modules/admin-users/admin-users.repository', () => repository);
vi.mock('../../src/configs/db', () => {
    const chain = {
        from: () => chain,
        where: () => chain,
        limit: () => Promise.resolve(database.rows),
    };
    return { db: { select: () => chain }, pool: { end: () => Promise.resolve() } };
});

const rules = await import('../../src/modules/admin-users/admin-users.rules');
const service = await import('../../src/modules/admin-users/admin-users.service');
const { adminUserListQuerySchema } = await import('../../src/modules/admin-users/admin-users.schema');
const { signAccessToken } = await import('../../src/utils/jwt');
const { default: app } = await import('../../src/app');

const adminId = 'b75659a2-2a83-47a5-93ad-37ebfd2224cf';
const otherId = 'c1c6d1e0-7b7f-4a3c-9f55-2b5cf3a1f009';

async function rejection(promise: Promise<unknown>): Promise<ApiError> {
    try {
        await promise;
    } catch (error) {
        return error as ApiError;
    }
    throw new Error('Mong đợi promise bị reject');
}

function userRow(overrides: Record<string, unknown> = {}) {
    return {
        id: otherId,
        email: 'khach@example.com',
        fullName: 'Nguyễn Văn A',
        phone: '0901234567',
        status: 'ACTIVE',
        createdAt: '2026-11-20T03:00:00.000Z',
        lastLoginAt: null,
        ...overrides,
    };
}

function detail(overrides: Record<string, unknown> = {}) {
    return {
        user: userRow(),
        roles: ['CUSTOMER'],
        orderCount: 3,
        addresses: [
            {
                id: 'a1',
                recipientName: 'Nguyễn Văn A',
                recipientPhone: '0901234567',
                province: 'TP. Hồ Chí Minh',
                ward: null,
                addressLine: '12 Nguyễn Huệ',
                label: 'Nhà',
                isDefault: true,
            },
        ],
        ...overrides,
    };
}

beforeEach(() => {
    vi.clearAllMocks();
    database.rows = [{ id: adminId, status: 'ACTIVE' }];
});

describe('quy tắc khóa và mở khóa', () => {
    it('khóa được mọi tài khoản chưa bị khóa', () => {
        expect(rules.canLock('ACTIVE')).toBe(true);
        expect(rules.canLock('INACTIVE')).toBe(true);
        expect(rules.canLock('BLOCKED')).toBe(false);
    });

    it('chỉ mở khóa tài khoản đang bị khóa', () => {
        expect(rules.canUnlock('BLOCKED')).toBe(true);
        expect(rules.canUnlock('ACTIVE')).toBe(false);
        expect(rules.canUnlock('INACTIVE')).toBe(false);
    });

    it('nhận ra việc tự khóa chính mình', () => {
        expect(rules.isSelf(adminId, adminId)).toBe(true);
        expect(rules.isSelf(adminId, otherId)).toBe(false);
    });
});

describe('validate danh sách người dùng', () => {
    it('có mặc định 20 dòng', () => {
        expect(adminUserListQuerySchema.parse({})).toEqual({ page: 1, limit: 20 });
    });

    it('nhận tìm kiếm và lọc trạng thái hợp lệ', () => {
        expect(adminUserListQuerySchema.parse({ search: '  an  ', status: 'BLOCKED' })).toMatchObject({
            search: 'an',
            status: 'BLOCKED',
        });
    });

    it('từ chối trạng thái lạ, limit quá lớn và field lạ', () => {
        expect(adminUserListQuerySchema.safeParse({ status: 'LA' }).success).toBe(false);
        expect(adminUserListQuerySchema.safeParse({ limit: '101' }).success).toBe(false);
        expect(adminUserListQuerySchema.safeParse({ role: 'ADMIN' }).success).toBe(false);
    });
});

describe('danh sách người dùng', () => {
    it('ghép vai trò, số đơn và phân trang', async () => {
        repository.findUsersPage.mockResolvedValue({
            rows: [userRow(), userRow({ id: 'u2', email: 'b@example.com' })],
            roles: new Map([[otherId, ['CUSTOMER']]]),
            orderCounts: new Map([[otherId, 4]]),
            total: 41,
        });

        const { users, meta } = await service.listUsers({ page: 3, limit: 20 });

        expect(users[0]).toMatchObject({ roles: ['CUSTOMER'], orderCount: 4, email: 'khach@example.com' });
        expect(users[1]).toMatchObject({ roles: [], orderCount: 0 });
        expect(meta).toEqual({
            page: 3,
            limit: 20,
            totalItems: 41,
            totalPages: 3,
            hasNextPage: false,
            hasPreviousPage: true,
        });
    });

    it('không để lộ mật khẩu hay token dù repository trả dư trường', async () => {
        repository.findUsersPage.mockResolvedValue({
            rows: [{ ...userRow(), passwordHash: 'bi-mat', tokenHash: 'bi-mat' }],
            roles: new Map(),
            orderCounts: new Map(),
            total: 1,
        });

        const { users } = await service.listUsers({ page: 1, limit: 20 });

        expect(Object.keys(users[0]!).sort()).toEqual(
            ['createdAt', 'email', 'fullName', 'id', 'lastLoginAt', 'orderCount', 'phone', 'roles', 'status'],
        );
        expect(JSON.stringify(users)).not.toContain('bi-mat');
    });

    it('chi tiết cũng không để lộ trường nhạy cảm', async () => {
        repository.findUserDetail.mockResolvedValue(
            detail({ user: { ...userRow(), passwordHash: 'bi-mat' } }),
        );

        const view = await service.getUser(adminId, otherId);

        expect(JSON.stringify(view)).not.toContain('bi-mat');
    });

    it('danh sách trống có totalPages = 0', async () => {
        repository.findUsersPage.mockResolvedValue({ rows: [], roles: new Map(), orderCounts: new Map(), total: 0 });

        const { meta } = await service.listUsers({ page: 1, limit: 20 });

        expect(meta).toMatchObject({ totalPages: 0, hasNextPage: false, hasPreviousPage: false });
    });
});

describe('chi tiết người dùng', () => {
    it('trả vai trò, địa chỉ, số đơn và thao tác cho phép', async () => {
        repository.findUserDetail.mockResolvedValue(detail());

        const view = await service.getUser(adminId, otherId);

        expect(view).toMatchObject({ roles: ['CUSTOMER'], orderCount: 3, isSelf: false });
        expect(view.addresses).toHaveLength(1);
        expect(view.actions).toEqual({ canLock: true, canUnlock: false });
    });

    it('tài khoản đang bị khóa chỉ cho mở khóa', async () => {
        repository.findUserDetail.mockResolvedValue(detail({ user: userRow({ status: 'BLOCKED' }) }));

        const view = await service.getUser(adminId, otherId);

        expect(view.actions).toEqual({ canLock: false, canUnlock: true });
    });

    it('chính admin đang đăng nhập không có nút khóa', async () => {
        repository.findUserDetail.mockResolvedValue(detail({ user: userRow({ id: adminId }), roles: ['ADMIN'] }));

        const view = await service.getUser(adminId, adminId);

        expect(view.isSelf).toBe(true);
        expect(view.actions.canLock).toBe(false);
    });

    it('người dùng không tồn tại trả 404', async () => {
        repository.findUserDetail.mockResolvedValue(null);

        const error = await rejection(service.getUser(adminId, otherId));

        expect(error).toMatchObject({ statusCode: 404, code: 'USER_NOT_FOUND' });
    });
});

describe('khóa và mở khóa', () => {
    it('khóa thành công trả chi tiết mới', async () => {
        repository.changeUserStatus.mockResolvedValue({ status: 'OK' });
        repository.findUserDetail.mockResolvedValue(detail({ user: userRow({ status: 'BLOCKED' }) }));

        const view = await service.changeStatus(adminId, otherId, 'LOCK');

        expect(repository.changeUserStatus).toHaveBeenCalledWith(adminId, otherId, 'LOCK');
        expect(view.status).toBe('BLOCKED');
    });

    it('mở khóa truyền đúng hành động', async () => {
        repository.changeUserStatus.mockResolvedValue({ status: 'OK' });
        repository.findUserDetail.mockResolvedValue(detail());

        await service.changeStatus(adminId, otherId, 'UNLOCK');

        expect(repository.changeUserStatus).toHaveBeenCalledWith(adminId, otherId, 'UNLOCK');
    });

    it.each([
        [{ status: 'USER_NOT_FOUND' }, 404, 'USER_NOT_FOUND'],
        [{ status: 'CANNOT_LOCK_SELF' }, 422, 'CANNOT_LOCK_SELF'],
        [{ status: 'ALREADY_BLOCKED' }, 422, 'USER_ALREADY_BLOCKED'],
        [{ status: 'NOT_BLOCKED' }, 422, 'USER_NOT_BLOCKED'],
    ])('kết quả repository %j', async (result, statusCode, code) => {
        repository.changeUserStatus.mockResolvedValue(result);

        const error = await rejection(service.changeStatus(adminId, otherId, 'LOCK'));

        expect(error).toMatchObject({ statusCode, code });
        expect(repository.findUserDetail).not.toHaveBeenCalled();
    });
});

describe('route quản trị người dùng yêu cầu role ADMIN', () => {
    const routes = [
        ['get', '/api/v1/admin/users'],
        ['get', `/api/v1/admin/users/${otherId}`],
        ['post', `/api/v1/admin/users/${otherId}/lock`],
        ['post', `/api/v1/admin/users/${otherId}/unlock`],
    ] as const;

    it.each(routes)('%s %s trả 401 khi chưa đăng nhập', async (method, path) => {
        const response = await request(app)[method](path);

        expect(response.status).toBe(401);
        expect(response.body.error.code).toBe('AUTHENTICATION_REQUIRED');
    });

    it.each(routes)('%s %s trả 403 khi là CUSTOMER', async (method, path) => {
        const token = signAccessToken({ sub: adminId, roles: ['CUSTOMER'] });
        const response = await request(app)[method](path).set('Authorization', `Bearer ${token}`);

        expect(response.status).toBe(403);
        expect(response.body.error.code).toBe('FORBIDDEN');
    });

    it('ADMIN gửi bộ lọc sai bị từ chối 422 trước khi chạm DB', async () => {
        const token = signAccessToken({ sub: adminId, roles: ['ADMIN'] });
        const response = await request(app).get('/api/v1/admin/users?status=LA').set('Authorization', `Bearer ${token}`);

        expect(response.status).toBe(422);
        expect(repository.findUsersPage).not.toHaveBeenCalled();
    });

    it('ADMIN gửi userId không phải UUID bị từ chối 422', async () => {
        const token = signAccessToken({ sub: adminId, roles: ['ADMIN'] });
        const response = await request(app)
            .post('/api/v1/admin/users/khong-phai-uuid/lock')
            .set('Authorization', `Bearer ${token}`);

        expect(response.status).toBe(422);
        expect(repository.changeUserStatus).not.toHaveBeenCalled();
    });
});
