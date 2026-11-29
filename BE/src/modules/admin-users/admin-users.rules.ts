export const USER_STATUSES = ['ACTIVE', 'INACTIVE', 'BLOCKED'] as const;
export type UserStatus = (typeof USER_STATUSES)[number];

/** Khóa được mọi tài khoản chưa bị khóa (kể cả `INACTIVE`). */
export function canLock(status: string): boolean {
    return status !== 'BLOCKED';
}

/** Chỉ mở khóa tài khoản đang bị khóa; mở khóa đưa về `ACTIVE`. */
export function canUnlock(status: string): boolean {
    return status === 'BLOCKED';
}

/**
 * Vai trò admin có thể cấp hoặc gỡ. `CUSTOMER` là vai trò nền của mọi tài khoản nên luôn được giữ và không nằm trong
 * danh sách chỉnh sửa.
 */
export const ASSIGNABLE_ROLES = ['ADMIN', 'FLORIST'] as const;
export type AssignableRole = (typeof ASSIGNABLE_ROLES)[number];

export type RoleChangeFailure = 'CANNOT_REMOVE_OWN_ADMIN' | 'LAST_ADMIN' | 'FLORIST_HAS_ACTIVE_JOURNEYS';

export type RoleChangePlan =
    | { ok: true; add: AssignableRole[]; remove: AssignableRole[] }
    | { ok: false; reason: RoleChangeFailure };

export interface RoleChangeContext {
    adminId: string;
    userId: string;
    /** Vai trò hiện có của người bị sửa (gồm cả `CUSTOMER`). */
    current: readonly string[];
    /** Tập vai trò cấp thêm mong muốn sau khi sửa (không gồm `CUSTOMER`). */
    next: readonly AssignableRole[];
    /** Số admin đang hoạt động khác người bị sửa. */
    otherActiveAdmins: number;
    /** Số hành trình hoa đang làm mà người bị sửa đang phụ trách. */
    activeFloristJourneys: number;
}

/**
 * Tính việc cần thêm, cần gỡ và kiểm tra an toàn:
 * - Không tự gỡ quyền admin của chính mình.
 * - Không gỡ admin cuối cùng đang hoạt động (hệ thống không được thiếu người quản trị).
 * - Không gỡ florist đang phụ trách hành trình còn làm dở (phải phân công lại trước).
 * Gửi đúng tập vai trò hiện có thì không có gì đổi và vẫn thành công.
 */
export function planRoleChange(context: RoleChangeContext): RoleChangePlan {
    const has = (role: AssignableRole) => context.current.includes(role);
    const add = context.next.filter((role) => !has(role));
    const remove = ASSIGNABLE_ROLES.filter((role) => has(role) && !context.next.includes(role));

    if (remove.includes('ADMIN')) {
        if (context.adminId === context.userId) return { ok: false, reason: 'CANNOT_REMOVE_OWN_ADMIN' };
        if (context.otherActiveAdmins < 1) return { ok: false, reason: 'LAST_ADMIN' };
    }
    if (remove.includes('FLORIST') && context.activeFloristJourneys > 0) {
        return { ok: false, reason: 'FLORIST_HAS_ACTIVE_JOURNEYS' };
    }

    return { ok: true, add, remove };
}

/** Admin không được tự khóa chính mình để không bị mất quyền quản trị. */
export function isSelf(adminId: string, targetUserId: string): boolean {
    return adminId === targetUserId;
}
