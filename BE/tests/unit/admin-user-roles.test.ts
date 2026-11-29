import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApiError } from '../../src/utils/api-error';

const repository = vi.hoisted(() => ({
    changeUserRoles: vi.fn(),
    findUserDetail: vi.fn(),
    findUsersPage: vi.fn(),
    changeUserStatus: vi.fn(),
}));

vi.mock('../../src/modules/admin-users/admin-users.repository', () => repository);
vi.mock('../../src/configs/db', () => ({ db: {}, pool: { end: () => Promise.resolve() } }));

const rules = await import('../../src/modules/admin-users/admin-users.rules');
const service = await import('../../src/modules/admin-users/admin-users.service');
const { updateRolesSchema } = await import('../../src/modules/admin-users/admin-users.schema');

const adminId = 'b75659a2-2a83-47a5-93ad-37ebfd2224cf';
const userId = '9e1c6d1e-7b7f-4a3c-9f55-2b5cf3a1f999';

const context = (overrides: Partial<import('../../src/modules/admin-users/admin-users.rules').RoleChangeContext> = {}) => ({
    adminId,
    userId,
    current: ['CUSTOMER'],
    next: [] as Array<'ADMIN' | 'FLORIST'>,
    otherActiveAdmins: 1,
    activeFloristJourneys: 0,
    ...overrides,
});

async function rejection(promise: Promise<unknown>): Promise<ApiError> {
    try {
        await promise;
    } catch (error) {
        return error as ApiError;
    }
    throw new Error('Mong đợi promise bị reject');
}

beforeEach(() => vi.resetAllMocks());

describe('planRoleChange', () => {
    it('cấp thêm vai trò mà người dùng chưa có', () => {
        expect(rules.planRoleChange(context({ next: ['FLORIST'] }))).toEqual({ ok: true, add: ['FLORIST'], remove: [] });
        expect(rules.planRoleChange(context({ next: ['FLORIST', 'ADMIN'] }))).toEqual({ ok: true, add: ['FLORIST', 'ADMIN'], remove: [] });
    });

    it('gỡ vai trò không còn nằm trong tập mới', () => {
        const plan = rules.planRoleChange(context({ current: ['CUSTOMER', 'FLORIST', 'ADMIN'], next: ['FLORIST'] }));
        expect(plan).toEqual({ ok: true, add: [], remove: ['ADMIN'] });
    });

    it('gửi đúng tập hiện có thì không đổi gì nhưng vẫn thành công', () => {
        expect(rules.planRoleChange(context({ current: ['CUSTOMER', 'FLORIST'], next: ['FLORIST'] }))).toEqual({ ok: true, add: [], remove: [] });
    });

    it('không tự gỡ quyền admin của chính mình', () => {
        expect(rules.planRoleChange(context({ userId: adminId, current: ['CUSTOMER', 'ADMIN'], next: [] }))).toEqual({
            ok: false,
            reason: 'CANNOT_REMOVE_OWN_ADMIN',
        });
    });

    it('không gỡ admin cuối cùng đang hoạt động', () => {
        expect(rules.planRoleChange(context({ current: ['CUSTOMER', 'ADMIN'], next: [], otherActiveAdmins: 0 }))).toEqual({
            ok: false,
            reason: 'LAST_ADMIN',
        });
        expect(rules.planRoleChange(context({ current: ['CUSTOMER', 'ADMIN'], next: [], otherActiveAdmins: 1 })).ok).toBe(true);
    });

    it('không gỡ florist đang phụ trách bó hoa chưa xong', () => {
        expect(rules.planRoleChange(context({ current: ['CUSTOMER', 'FLORIST'], next: [], activeFloristJourneys: 2 }))).toEqual({
            ok: false,
            reason: 'FLORIST_HAS_ACTIVE_JOURNEYS',
        });
        expect(rules.planRoleChange(context({ current: ['CUSTOMER', 'FLORIST'], next: [], activeFloristJourneys: 0 })).ok).toBe(true);
    });

    it('thêm quyền admin không bị chặn bởi các kiểm tra gỡ', () => {
        expect(rules.planRoleChange(context({ otherActiveAdmins: 0, next: ['ADMIN'] })).ok).toBe(true);
    });
});

describe('updateRolesSchema', () => {
    it('chỉ nhận ADMIN hoặc FLORIST, bỏ trùng, và chặn CUSTOMER cùng trường lạ', () => {
        expect(updateRolesSchema.parse({ roles: ['FLORIST', 'FLORIST'] }).roles).toEqual(['FLORIST']);
        expect(updateRolesSchema.parse({ roles: [] }).roles).toEqual([]);
        expect(updateRolesSchema.safeParse({ roles: ['CUSTOMER'] }).success).toBe(false);
        expect(updateRolesSchema.safeParse({ roles: ['SUPERUSER'] }).success).toBe(false);
        expect(updateRolesSchema.safeParse({ roles: [], extra: 1 }).success).toBe(false);
        expect(updateRolesSchema.safeParse({}).success).toBe(false);
    });
});

describe('changeRoles (service)', () => {
    const input = { roles: ['FLORIST' as const] };

    it.each([
        ['CANNOT_REMOVE_OWN_ADMIN', 422],
        ['LAST_ADMIN', 409],
        ['FLORIST_HAS_ACTIVE_JOURNEYS', 409],
    ] as const)('map lý do %s sang lỗi %i', async (reason, statusCode) => {
        repository.changeUserRoles.mockResolvedValue({ status: 'FAILED', reason });

        expect(await rejection(service.changeRoles(adminId, userId, input))).toMatchObject({ statusCode, code: reason });
    });

    it('trả 404 khi không có người dùng', async () => {
        repository.changeUserRoles.mockResolvedValue({ status: 'USER_NOT_FOUND' });

        expect(await rejection(service.changeRoles(adminId, userId, input))).toMatchObject({ statusCode: 404, code: 'USER_NOT_FOUND' });
    });

    it('thành công trả chi tiết người dùng mới', async () => {
        repository.changeUserRoles.mockResolvedValue({ status: 'OK', added: ['FLORIST'], removed: [] });
        repository.findUserDetail.mockResolvedValue({
            user: { id: userId, email: 'a@b.co', fullName: 'A', phone: null, status: 'ACTIVE', createdAt: '2026-01-01', lastLoginAt: null },
            roles: ['CUSTOMER', 'FLORIST'],
            orderCount: 0,
            addresses: [],
        });

        const detail = await service.changeRoles(adminId, userId, input);

        expect(detail.roles).toEqual(['CUSTOMER', 'FLORIST']);
        expect(repository.changeUserRoles).toHaveBeenCalledWith(adminId, userId, ['FLORIST']);
    });
});
