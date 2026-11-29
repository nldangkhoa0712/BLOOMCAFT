import { and, asc, count, desc, eq, ilike, inArray, isNull, ne, or, sql, type SQL } from 'drizzle-orm';
import { db } from '../../configs/db';
import {
    floristAssignmentsInFulfillment,
    flowerJourneysInFulfillment,
    ordersInCommerce,
    refreshTokensInIdentity,
    rolesInIdentity,
    userAddressesInIdentity,
    userRolesInIdentity,
    usersInIdentity,
} from '../../db/drizzle/schema';
import { normalizePhone } from '../../utils/phone';
import { containsPattern } from '../../utils/sql-like';
import {
    canLock,
    canUnlock,
    isSelf,
    planRoleChange,
    type AssignableRole,
    type RoleChangeFailure,
} from './admin-users.rules';
import type { AdminUserListQuery } from './admin-users.schema';

const now = (): string => new Date().toISOString();

export interface AdminUserRow {
    id: string;
    email: string;
    fullName: string;
    phone: string | null;
    status: string;
    createdAt: string;
    lastLoginAt: string | null;
}

export interface AdminUserAddressRow {
    id: string;
    recipientName: string;
    recipientPhone: string;
    province: string;
    ward: string | null;
    addressLine: string;
    label: string | null;
    isDefault: boolean;
}

const userColumns = {
    id: usersInIdentity.id,
    email: usersInIdentity.email,
    fullName: usersInIdentity.fullName,
    phone: usersInIdentity.phone,
    status: usersInIdentity.status,
    createdAt: usersInIdentity.createdAt,
    lastLoginAt: usersInIdentity.lastLoginAt,
};

function buildConditions(query: AdminUserListQuery): SQL | undefined {
    const conditions: SQL[] = [];

    if (query.status) conditions.push(eq(usersInIdentity.status, query.status));

    if (query.search) {
        // SĐT lưu dạng chuẩn hóa (không khoảng trắng), nên so khớp thêm bản chuẩn hóa của ô tìm kiếm.
        const searchCondition = or(
            ilike(usersInIdentity.email, containsPattern(query.search)),
            ilike(usersInIdentity.fullName, containsPattern(query.search)),
            ilike(usersInIdentity.phone, containsPattern(normalizePhone(query.search))),
        );
        if (searchCondition) conditions.push(searchCondition);
    }

    return conditions.length > 0 ? and(...conditions) : undefined;
}

async function findRoles(userIds: string[]): Promise<Map<string, string[]>> {
    const byUser = new Map<string, string[]>();
    if (userIds.length === 0) return byUser;

    const rows = await db
        .select({ userId: userRolesInIdentity.userId, code: rolesInIdentity.code })
        .from(userRolesInIdentity)
        .innerJoin(rolesInIdentity, eq(rolesInIdentity.id, userRolesInIdentity.roleId))
        .where(inArray(userRolesInIdentity.userId, userIds))
        .orderBy(asc(rolesInIdentity.code));

    for (const row of rows) {
        const bucket = byUser.get(row.userId);
        if (bucket) bucket.push(row.code);
        else byUser.set(row.userId, [row.code]);
    }
    return byUser;
}

async function findOrderCounts(userIds: string[]): Promise<Map<string, number>> {
    const byUser = new Map<string, number>();
    if (userIds.length === 0) return byUser;

    const rows = await db
        .select({ userId: ordersInCommerce.userId, total: sql<number>`count(*)::int` })
        .from(ordersInCommerce)
        .where(inArray(ordersInCommerce.userId, userIds))
        .groupBy(ordersInCommerce.userId);

    for (const row of rows) byUser.set(row.userId, row.total);
    return byUser;
}

export async function findUsersPage(query: AdminUserListQuery): Promise<{
    rows: AdminUserRow[];
    roles: Map<string, string[]>;
    orderCounts: Map<string, number>;
    total: number;
}> {
    const where = buildConditions(query);

    const [totalRow] = await db.select({ total: count() }).from(usersInIdentity).where(where);

    const rows = await db
        .select(userColumns)
        .from(usersInIdentity)
        .where(where)
        .orderBy(desc(usersInIdentity.createdAt), asc(usersInIdentity.id))
        .limit(query.limit)
        .offset((query.page - 1) * query.limit);

    const ids = rows.map((row) => row.id);
    const [roles, orderCounts] = await Promise.all([findRoles(ids), findOrderCounts(ids)]);

    return { rows, roles, orderCounts, total: totalRow?.total ?? 0 };
}

export async function findUserDetail(userId: string): Promise<{
    user: AdminUserRow;
    roles: string[];
    orderCount: number;
    addresses: AdminUserAddressRow[];
} | null> {
    const [user] = await db.select(userColumns).from(usersInIdentity).where(eq(usersInIdentity.id, userId)).limit(1);
    if (!user) return null;

    const [roles, orderCounts, addresses] = await Promise.all([
        findRoles([userId]),
        findOrderCounts([userId]),
        db
            .select({
                id: userAddressesInIdentity.id,
                recipientName: userAddressesInIdentity.recipientName,
                recipientPhone: userAddressesInIdentity.recipientPhone,
                province: userAddressesInIdentity.province,
                ward: userAddressesInIdentity.ward,
                addressLine: userAddressesInIdentity.addressLine,
                label: userAddressesInIdentity.label,
                isDefault: userAddressesInIdentity.isDefault,
            })
            .from(userAddressesInIdentity)
            .where(eq(userAddressesInIdentity.userId, userId))
            .orderBy(desc(userAddressesInIdentity.isDefault), desc(userAddressesInIdentity.createdAt)),
    ]);

    return { user, roles: roles.get(userId) ?? [], orderCount: orderCounts.get(userId) ?? 0, addresses };
}

export type ChangeRolesResult =
    | { status: 'OK'; added: string[]; removed: string[] }
    | { status: 'USER_NOT_FOUND' }
    | { status: 'FAILED'; reason: RoleChangeFailure };

/**
 * Đổi vai trò trong một transaction. Khoá advisory theo thao tác đổi vai trò để hai admin cùng lúc không thể
 * gỡ quyền của nhau và để hệ thống không còn admin nào. Gỡ vai trò thì thu hồi refresh token của người đó,
 * nên quyền cũ không còn dùng được sau khi access token (tối đa 15 phút) hết hạn; thêm vai trò có hiệu lực ở lần làm mới kế tiếp.
 */
export async function changeUserRoles(
    adminId: string,
    userId: string,
    next: readonly AssignableRole[],
): Promise<ChangeRolesResult> {
    return db.transaction(async (tx): Promise<ChangeRolesResult> => {
        await tx.execute(sql`select pg_advisory_xact_lock(hashtext('admin-role-change'))`);

        const [user] = await tx
            .select({ id: usersInIdentity.id })
            .from(usersInIdentity)
            .where(eq(usersInIdentity.id, userId))
            .for('update')
            .limit(1);
        if (!user) return { status: 'USER_NOT_FOUND' };

        const currentRows = await tx
            .select({ code: rolesInIdentity.code })
            .from(userRolesInIdentity)
            .innerJoin(rolesInIdentity, eq(rolesInIdentity.id, userRolesInIdentity.roleId))
            .where(eq(userRolesInIdentity.userId, userId));
        const current = currentRows.map((row) => row.code);

        const [admins] = await tx
            .select({ total: count() })
            .from(usersInIdentity)
            .innerJoin(userRolesInIdentity, eq(userRolesInIdentity.userId, usersInIdentity.id))
            .innerJoin(rolesInIdentity, eq(rolesInIdentity.id, userRolesInIdentity.roleId))
            .where(and(eq(rolesInIdentity.code, 'ADMIN'), eq(usersInIdentity.status, 'ACTIVE'), ne(usersInIdentity.id, userId)));

        const [journeys] = await tx
            .select({ total: count() })
            .from(floristAssignmentsInFulfillment)
            .innerJoin(flowerJourneysInFulfillment, eq(flowerJourneysInFulfillment.id, floristAssignmentsInFulfillment.journeyId))
            .where(
                and(
                    eq(floristAssignmentsInFulfillment.floristId, userId),
                    isNull(floristAssignmentsInFulfillment.unassignedAt),
                    inArray(flowerJourneysInFulfillment.status, ['NOT_STARTED', 'IN_PROGRESS', 'QC_PENDING']),
                ),
            );

        const plan = planRoleChange({
            adminId,
            userId,
            current,
            next,
            otherActiveAdmins: admins?.total ?? 0,
            activeFloristJourneys: journeys?.total ?? 0,
        });
        if (!plan.ok) return { status: 'FAILED', reason: plan.reason };

        if (plan.add.length > 0 || plan.remove.length > 0) {
            const roleRows = await tx
                .select({ id: rolesInIdentity.id, code: rolesInIdentity.code })
                .from(rolesInIdentity)
                .where(inArray(rolesInIdentity.code, [...plan.add, ...plan.remove]));
            const idOf = (code: string) => roleRows.find((row) => row.code === code)!.id;

            if (plan.remove.length > 0) {
                await tx
                    .delete(userRolesInIdentity)
                    .where(
                        and(
                            eq(userRolesInIdentity.userId, userId),
                            inArray(userRolesInIdentity.roleId, plan.remove.map(idOf)),
                        ),
                    );
                await tx
                    .update(refreshTokensInIdentity)
                    .set({ revokedAt: now() })
                    .where(and(eq(refreshTokensInIdentity.userId, userId), isNull(refreshTokensInIdentity.revokedAt)));
            }
            if (plan.add.length > 0) {
                await tx.insert(userRolesInIdentity).values(plan.add.map((code) => ({ userId, roleId: idOf(code) })));
            }

            // Chưa có bảng nhật ký kiểm toán (cần migration), nên ghi dòng log có cấu trúc để truy vết ai đổi gì.
            console.info(
                `[audit] ROLE_CHANGE ${JSON.stringify({ by: adminId, user: userId, added: plan.add, removed: plan.remove })}`,
            );
        }

        return { status: 'OK', added: plan.add, removed: plan.remove };
    });
}

export type ChangeStatusResult =
    | { status: 'OK' }
    | { status: 'USER_NOT_FOUND' }
    | { status: 'CANNOT_LOCK_SELF' }
    | { status: 'ALREADY_BLOCKED' }
    | { status: 'NOT_BLOCKED' };

/**
 * Khóa hoặc mở khóa tài khoản trong một transaction có khóa dòng người dùng.
 * Khóa: đặt `BLOCKED` và thu hồi mọi refresh token chưa thu hồi, nên phiên đăng nhập đang có
 * không làm mới được nữa (access token còn hạn cũng bị `authenticate` từ chối vì tài khoản không `ACTIVE`).
 * Mở khóa: đưa về `ACTIVE`; người dùng phải đăng nhập lại.
 */
export async function changeUserStatus(
    adminId: string,
    userId: string,
    action: 'LOCK' | 'UNLOCK',
): Promise<ChangeStatusResult> {
    return db.transaction(async (tx): Promise<ChangeStatusResult> => {
        const [user] = await tx
            .select({ id: usersInIdentity.id, status: usersInIdentity.status })
            .from(usersInIdentity)
            .where(eq(usersInIdentity.id, userId))
            .for('update')
            .limit(1);
        if (!user) return { status: 'USER_NOT_FOUND' };

        if (action === 'LOCK') {
            if (isSelf(adminId, userId)) return { status: 'CANNOT_LOCK_SELF' };
            if (!canLock(user.status)) return { status: 'ALREADY_BLOCKED' };

            await tx
                .update(usersInIdentity)
                .set({ status: 'BLOCKED', updatedAt: now() })
                .where(eq(usersInIdentity.id, userId));

            await tx
                .update(refreshTokensInIdentity)
                .set({ revokedAt: now() })
                .where(and(eq(refreshTokensInIdentity.userId, userId), isNull(refreshTokensInIdentity.revokedAt)));

            return { status: 'OK' };
        }

        if (!canUnlock(user.status)) return { status: 'NOT_BLOCKED' };

        await tx
            .update(usersInIdentity)
            .set({ status: 'ACTIVE', updatedAt: now() })
            .where(eq(usersInIdentity.id, userId));

        return { status: 'OK' };
    });
}
