import { ApiError } from '../../utils/api-error';
import type { PaginationMeta } from '../../utils/api-response';
import * as repository from './admin-users.repository';
import type { AdminUserAddressRow, AdminUserRow } from './admin-users.repository';
import { canLock, canUnlock, isSelf, type RoleChangeFailure } from './admin-users.rules';
import type { AdminUserListQuery, UpdateRolesInput } from './admin-users.schema';

export interface AdminUserSummaryView extends AdminUserRow {
    roles: string[];
    orderCount: number;
}

export interface AdminUserDetailView extends AdminUserSummaryView {
    addresses: AdminUserAddressRow[];
    /** Thao tác đang được phép với tài khoản này, tính theo trạng thái hiện tại và người đang xem. */
    actions: { canLock: boolean; canUnlock: boolean };
    isSelf: boolean;
}

/** Chọn tường minh từng trường để dữ liệu nhạy cảm (mật khẩu, token) không thể lọt ra ngoài dù repository có trả dư. */
export function buildUserSummary(row: AdminUserRow, roles: string[], orderCount: number): AdminUserSummaryView {
    return {
        id: row.id,
        email: row.email,
        fullName: row.fullName,
        phone: row.phone,
        status: row.status,
        createdAt: row.createdAt,
        lastLoginAt: row.lastLoginAt,
        roles,
        orderCount,
    };
}

export function buildUserDetail(
    adminId: string,
    detail: { user: AdminUserRow; roles: string[]; orderCount: number; addresses: AdminUserAddressRow[] },
): AdminUserDetailView {
    const self = isSelf(adminId, detail.user.id);

    return {
        ...buildUserSummary(detail.user, detail.roles, detail.orderCount),
        addresses: detail.addresses,
        isSelf: self,
        actions: { canLock: !self && canLock(detail.user.status), canUnlock: canUnlock(detail.user.status) },
    };
}

const userNotFound = (): ApiError => new ApiError(404, 'USER_NOT_FOUND', 'Không tìm thấy người dùng');

export async function listUsers(
    query: AdminUserListQuery,
): Promise<{ users: AdminUserSummaryView[]; meta: PaginationMeta }> {
    const { rows, roles, orderCounts, total } = await repository.findUsersPage(query);
    const totalPages = total === 0 ? 0 : Math.ceil(total / query.limit);

    return {
        users: rows.map((row) => buildUserSummary(row, roles.get(row.id) ?? [], orderCounts.get(row.id) ?? 0)),
        meta: {
            page: query.page,
            limit: query.limit,
            totalItems: total,
            totalPages,
            hasNextPage: query.page < totalPages,
            hasPreviousPage: query.page > 1 && totalPages > 0,
        },
    };
}

export async function getUser(adminId: string, userId: string): Promise<AdminUserDetailView> {
    const detail = await repository.findUserDetail(userId);
    if (!detail) throw userNotFound();
    return buildUserDetail(adminId, detail);
}

const roleFailureMessages: Record<RoleChangeFailure, { status: number; message: string }> = {
    CANNOT_REMOVE_OWN_ADMIN: { status: 422, message: 'Bạn không thể tự gỡ quyền quản trị của chính mình' },
    LAST_ADMIN: { status: 409, message: 'Không thể gỡ quyền của quản trị viên cuối cùng đang hoạt động' },
    FLORIST_HAS_ACTIVE_JOURNEYS: {
        status: 409,
        message: 'Florist này đang phụ trách bó hoa chưa xong. Hãy phân công lại các bó hoa đó trước khi gỡ vai trò',
    },
};

/** Đặt tập vai trò cấp thêm (ADMIN, FLORIST) cho người dùng. `CUSTOMER` luôn được giữ. */
export async function changeRoles(
    adminId: string,
    userId: string,
    input: UpdateRolesInput,
): Promise<AdminUserDetailView> {
    const result = await repository.changeUserRoles(adminId, userId, input.roles);

    switch (result.status) {
        case 'OK':
            return getUser(adminId, userId);
        case 'USER_NOT_FOUND':
            throw userNotFound();
        case 'FAILED': {
            const failure = roleFailureMessages[result.reason];
            throw new ApiError(failure.status, result.reason, failure.message);
        }
    }
}

export async function changeStatus(
    adminId: string,
    userId: string,
    action: 'LOCK' | 'UNLOCK',
): Promise<AdminUserDetailView> {
    const result = await repository.changeUserStatus(adminId, userId, action);

    switch (result.status) {
        case 'OK':
            return getUser(adminId, userId);
        case 'USER_NOT_FOUND':
            throw userNotFound();
        case 'CANNOT_LOCK_SELF':
            throw new ApiError(422, 'CANNOT_LOCK_SELF', 'Bạn không thể tự khóa tài khoản của chính mình');
        case 'ALREADY_BLOCKED':
            throw new ApiError(422, 'USER_ALREADY_BLOCKED', 'Tài khoản này đã bị khóa');
        case 'NOT_BLOCKED':
            throw new ApiError(422, 'USER_NOT_BLOCKED', 'Tài khoản này không bị khóa nên không cần mở khóa');
    }
}
