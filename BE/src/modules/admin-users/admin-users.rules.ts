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

/** Admin không được tự khóa chính mình để không bị mất quyền quản trị. */
export function isSelf(adminId: string, targetUserId: string): boolean {
    return adminId === targetUserId;
}
