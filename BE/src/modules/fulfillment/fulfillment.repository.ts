import { and, asc, count, desc, eq, inArray, isNull, notInArray, sql, type SQL } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { db } from '../../configs/db';
import {
    floristAssignmentsInFulfillment as assignments,
    flowerJourneysInFulfillment as journeys,
    journeyPhotosInFulfillment as photos,
    journeyStepsInFulfillment as steps,
    orderItemsInCommerce,
    orderStatusHistoriesInCommerce,
    ordersInCommerce,
    qualityChecksInFulfillment as qualityChecks,
    rolesInIdentity,
    userRolesInIdentity,
    usersInIdentity,
} from '../../db/drizzle/schema';
import { containsPattern } from '../../utils/sql-like';
import type { Tx } from '../addresses/addresses.repository';
import { consumeOrderItemIngredients } from '../admin-ingredients/ingredient-consumption';
import {
    MAX_PHOTOS_PER_STEP,
    PHOTO_REQUIRED_STEP,
    STEP_CODES,
    WORK_GROUP_STATUSES,
    canDeletePhoto,
    describeJourneyEvent,
    planTransition,
    sequenceOf,
    toCustomerStepStatus,
    type JourneyStatus,
    type WorkGroup,
    type QcResult,
    type StepAction,
    type StepCode,
    type StepState,
    type StepStatus,
    type TransitionFailure,
} from './fulfillment.rules';

const now = (): string => new Date().toISOString();
/** Mốc thời gian của chính DB: ssigned_at mặc định theo đồng hồ DB và có ràng buộc unassigned_at >= assigned_at, nên không dùng đồng hồ của Node (có thể lệch). */
const dbNow = () => sql`now()`;

/* ------------------------- Đồng bộ với đơn hàng (trong transaction của đơn) ------------------------- */

/**
 * Tạo hành trình cho từng đơn vị của từng dòng đơn, mỗi hành trình có đủ 5 bước. Chạy lại là no-op
 * (đơn đã có hành trình thì bỏ qua). Trả số hành trình mới tạo.
 */
export async function createJourneysForOrder(tx: Tx, orderId: string): Promise<number> {
    const [existing] = await tx.select({ id: journeys.id }).from(journeys).where(eq(journeys.orderId, orderId)).limit(1);
    if (existing) return 0;

    const items = await tx
        .select({ id: orderItemsInCommerce.id, quantity: orderItemsInCommerce.quantity })
        .from(orderItemsInCommerce)
        .where(eq(orderItemsInCommerce.orderId, orderId))
        .orderBy(asc(orderItemsInCommerce.createdAt), asc(orderItemsInCommerce.id));

    const rows = items.flatMap((item) =>
        Array.from({ length: item.quantity }, (_, index) => ({ orderId, orderItemId: item.id, unitNumber: index + 1 })),
    );
    if (rows.length === 0) return 0;

    const created = await tx.insert(journeys).values(rows).returning({ id: journeys.id });
    await tx.insert(steps).values(
        created.flatMap((journey) =>
            STEP_CODES.map((code) => ({ journeyId: journey.id, stepCode: code, sequenceNo: sequenceOf(code) })),
        ),
    );
    return created.length;
}

/** Huỷ đơn: mọi hành trình thành `CANCELLED` và bỏ phân công đang có. */
export async function cancelJourneysForOrder(tx: Tx, orderId: string): Promise<void> {
    const rows = await tx
        .update(journeys)
        .set({ status: 'CANCELLED', updatedAt: now() })
        .where(and(eq(journeys.orderId, orderId), notInArray(journeys.status, ['CANCELLED'])))
        .returning({ id: journeys.id });
    if (rows.length === 0) return;

    await tx
        .update(assignments)
        .set({ unassignedAt: dbNow() })
        .where(
            and(
                inArray(
                    assignments.journeyId,
                    rows.map((row) => row.id),
                ),
                isNull(assignments.unassignedAt),
            ),
        );
}

/** Số hành trình của đơn chưa sẵn sàng giao (chưa `READY` hoặc xong, không tính đã huỷ). */
export async function countUnshippableJourneys(tx: Tx, orderId: string): Promise<number> {
    const [row] = await tx
        .select({ total: count() })
        .from(journeys)
        .where(and(eq(journeys.orderId, orderId), notInArray(journeys.status, ['READY', 'COMPLETED', 'CANCELLED'])));
    return row?.total ?? 0;
}

/* ----------------------------------------- Đọc dữ liệu ----------------------------------------- */

export interface JourneyListRow {
    id: string;
    orderId: string;
    orderNumber: string;
    deliveryDate: string;
    itemName: string;
    unitNumber: number;
    /** `STANDARD` (sản phẩm có sẵn) hoặc `CUSTOM` (bó hoa thiết kế bằng AI). */
    itemType: string;
    status: string;
    floristId: string | null;
    floristName: string | null;
    createdAt: string;
    updatedAt: string;
    /** Bước hiện tại cần làm, suy ra từ các bước. */
    steps: StepState[];
}

export interface JourneyFilters {
    status?: string | undefined;
    /** Nhóm trạng thái (xem `WORK_GROUP_STATUSES`). */
    group?: WorkGroup | undefined;
    itemType?: string | undefined;
    /** `true`: đã có florist, `false`: chưa phân công. */
    assigned?: boolean | undefined;
    floristId?: string | undefined;
    search?: string | undefined;
    /** `true`: chỉ hành trình còn đang làm. */
    open?: boolean | undefined;
}

const OPEN_STATUSES = ['NOT_STARTED', 'IN_PROGRESS', 'QC_PENDING'];

function filterConditions(filters: JourneyFilters): SQL | undefined {
    const conditions: SQL[] = [];
    if (filters.status) conditions.push(eq(journeys.status, filters.status));
    if (filters.group) conditions.push(inArray(journeys.status, [...WORK_GROUP_STATUSES[filters.group]]));
    if (filters.itemType) conditions.push(eq(orderItemsInCommerce.itemType, filters.itemType));
    if (filters.open === true) conditions.push(inArray(journeys.status, OPEN_STATUSES));
    if (filters.floristId) conditions.push(eq(assignments.floristId, filters.floristId));
    if (filters.assigned === true) conditions.push(sql`${assignments.id} is not null`);
    if (filters.assigned === false) conditions.push(isNull(assignments.id));
    if (filters.search) conditions.push(sql`${ordersInCommerce.orderNumber} ilike ${containsPattern(filters.search)} escape '\\'`);
    return conditions.length > 0 ? and(...conditions) : undefined;
}

const activeAssignmentJoin = and(eq(assignments.journeyId, journeys.id), isNull(assignments.unassignedAt));

export async function findJourneysPage(
    filters: JourneyFilters,
    page: number,
    limit: number,
): Promise<{ rows: JourneyListRow[]; total: number }> {
    const where = filterConditions(filters);

    const [totalRow] = await db
        .select({ total: count() })
        .from(journeys)
        .innerJoin(ordersInCommerce, eq(ordersInCommerce.id, journeys.orderId))
        .innerJoin(orderItemsInCommerce, eq(orderItemsInCommerce.id, journeys.orderItemId))
        .leftJoin(assignments, activeAssignmentJoin)
        .where(where);

    const rows = await db
        .select({
            id: journeys.id,
            orderId: journeys.orderId,
            orderNumber: ordersInCommerce.orderNumber,
            deliveryDate: ordersInCommerce.deliveryDate,
            itemName: orderItemsInCommerce.productNameSnapshot,
            unitNumber: journeys.unitNumber,
            itemType: orderItemsInCommerce.itemType,
            status: journeys.status,
            floristId: assignments.floristId,
            floristName: usersInIdentity.fullName,
            createdAt: journeys.createdAt,
            updatedAt: journeys.updatedAt,
        })
        .from(journeys)
        .innerJoin(ordersInCommerce, eq(ordersInCommerce.id, journeys.orderId))
        .innerJoin(orderItemsInCommerce, eq(orderItemsInCommerce.id, journeys.orderItemId))
        .leftJoin(assignments, activeAssignmentJoin)
        .leftJoin(usersInIdentity, eq(usersInIdentity.id, assignments.floristId))
        .where(where)
        // Giao sớm lên trước, rồi theo thứ tự tạo để danh sách ổn định khi phân trang.
        .orderBy(asc(ordersInCommerce.deliveryDate), asc(journeys.createdAt), asc(journeys.id))
        .limit(limit)
        .offset((page - 1) * limit);

    const stepRows =
        rows.length === 0
            ? []
            : await db
                  .select({ journeyId: steps.journeyId, code: steps.stepCode, status: steps.status })
                  .from(steps)
                  .where(
                      inArray(
                          steps.journeyId,
                          rows.map((row) => row.id),
                      ),
                  )
                  .orderBy(asc(steps.sequenceNo));
    const stepsByJourney = new Map<string, StepState[]>();
    for (const row of stepRows) {
        const list = stepsByJourney.get(row.journeyId) ?? [];
        list.push({ code: row.code as StepCode, status: row.status as StepStatus });
        stepsByJourney.set(row.journeyId, list);
    }

    return {
        rows: rows.map((row) => ({ ...row, steps: stepsByJourney.get(row.id) ?? [] })),
        total: totalRow?.total ?? 0,
    };
}

export interface PhotoRow {
    id: string;
    secureUrl: string;
    caption: string | null;
    isPublic: boolean;
    createdAt: string;
}

export interface StepRow {
    id: string;
    code: StepCode;
    status: StepStatus;
    startedAt: string | null;
    completedAt: string | null;
    note: string | null;
    updatedByName: string | null;
    photos: PhotoRow[];
}

export interface QualityCheckRow {
    id: string;
    attemptNumber: number;
    result: QcResult;
    remarks: string | null;
    reviewerName: string;
    checkedAt: string;
}

export interface JourneyDetailRow extends Omit<JourneyListRow, 'steps'> {
    startedAt: string | null;
    completedAt: string | null;
    recipientName: string;
    deliveryNote: string | null;
    /** Bản chụp công thức lúc đặt; dạng thô, `toRecipeView` chuẩn hoá. */
    recipeSnapshot: unknown;
    detailSteps: StepRow[];
    qualityChecks: QualityCheckRow[];
}

export async function findJourneyDetail(journeyId: string): Promise<JourneyDetailRow | null> {
    const [journey] = await db
        .select({
            id: journeys.id,
            orderId: journeys.orderId,
            orderNumber: ordersInCommerce.orderNumber,
            deliveryDate: ordersInCommerce.deliveryDate,
            recipientName: ordersInCommerce.recipientName,
            deliveryNote: ordersInCommerce.deliveryNote,
            recipeSnapshot: orderItemsInCommerce.recipeSnapshot,
            itemName: orderItemsInCommerce.productNameSnapshot,
            unitNumber: journeys.unitNumber,
            itemType: orderItemsInCommerce.itemType,
            status: journeys.status,
            floristId: assignments.floristId,
            floristName: usersInIdentity.fullName,
            startedAt: journeys.startedAt,
            completedAt: journeys.completedAt,
            createdAt: journeys.createdAt,
            updatedAt: journeys.updatedAt,
        })
        .from(journeys)
        .innerJoin(ordersInCommerce, eq(ordersInCommerce.id, journeys.orderId))
        .innerJoin(orderItemsInCommerce, eq(orderItemsInCommerce.id, journeys.orderItemId))
        .leftJoin(assignments, activeAssignmentJoin)
        .leftJoin(usersInIdentity, eq(usersInIdentity.id, assignments.floristId))
        .where(eq(journeys.id, journeyId))
        .limit(1);
    if (!journey) return null;

    const stepRows = await db
        .select({
            id: steps.id,
            code: steps.stepCode,
            status: steps.status,
            startedAt: steps.startedAt,
            completedAt: steps.completedAt,
            note: steps.note,
            updatedByName: usersInIdentity.fullName,
        })
        .from(steps)
        .leftJoin(usersInIdentity, eq(usersInIdentity.id, steps.updatedBy))
        .where(eq(steps.journeyId, journeyId))
        .orderBy(asc(steps.sequenceNo));

    const photoRows = await db
        .select({
            id: photos.id,
            stepId: photos.stepId,
            secureUrl: photos.secureUrl,
            caption: photos.caption,
            isPublic: photos.isPublic,
            createdAt: photos.createdAt,
        })
        .from(photos)
        .where(
            inArray(
                photos.stepId,
                stepRows.map((step) => step.id),
            ),
        )
        .orderBy(asc(photos.createdAt), asc(photos.id));

    const checks = await db
        .select({
            id: qualityChecks.id,
            attemptNumber: qualityChecks.attemptNumber,
            result: qualityChecks.result,
            remarks: qualityChecks.remarks,
            reviewerName: usersInIdentity.fullName,
            checkedAt: qualityChecks.checkedAt,
        })
        .from(qualityChecks)
        .innerJoin(usersInIdentity, eq(usersInIdentity.id, qualityChecks.reviewerId))
        .innerJoin(steps, eq(steps.id, qualityChecks.stepId))
        .where(eq(steps.journeyId, journeyId))
        .orderBy(desc(qualityChecks.attemptNumber));

    return {
        ...journey,
        detailSteps: stepRows.map(({ id, ...step }) => ({
            id,
            ...step,
            code: step.code as StepCode,
            status: step.status as StepStatus,
            photos: photoRows
                .filter((photo) => photo.stepId === id)
                .map(({ stepId: _stepId, ...photo }) => photo),
        })),
        qualityChecks: checks.map((check) => ({ ...check, result: check.result as QcResult })),
    };
}

/** Hành trình của một đơn cho khách xem: chỉ các bước và ảnh công khai, không lộ tên florist hay ghi chú nội bộ. */
export interface CustomerJourneyRow {
    id: string;
    unitNumber: number;
    itemName: string;
    status: string;
    steps: Array<{ code: StepCode; status: StepStatus; completedAt: string | null; photos: Array<{ secureUrl: string; caption: string | null }> }>;
}

export async function findCustomerJourneys(orderId: string): Promise<CustomerJourneyRow[]> {
    const rows = await db
        .select({
            id: journeys.id,
            unitNumber: journeys.unitNumber,
            status: journeys.status,
            itemName: orderItemsInCommerce.productNameSnapshot,
        })
        .from(journeys)
        .innerJoin(orderItemsInCommerce, eq(orderItemsInCommerce.id, journeys.orderItemId))
        .where(eq(journeys.orderId, orderId))
        .orderBy(asc(journeys.createdAt), asc(journeys.unitNumber), asc(journeys.id));
    if (rows.length === 0) return [];

    const stepRows = await db
        .select({ id: steps.id, journeyId: steps.journeyId, code: steps.stepCode, status: steps.status, completedAt: steps.completedAt })
        .from(steps)
        .where(
            inArray(
                steps.journeyId,
                rows.map((row) => row.id),
            ),
        )
        .orderBy(asc(steps.sequenceNo));
    const photoRows = await db
        .select({ stepId: photos.stepId, secureUrl: photos.secureUrl, caption: photos.caption })
        .from(photos)
        .where(
            and(
                eq(photos.isPublic, true),
                inArray(
                    photos.stepId,
                    stepRows.map((step) => step.id),
                ),
            ),
        )
        .orderBy(asc(photos.createdAt));

    return rows.map((row) => ({
        ...row,
        steps: stepRows
            .filter((step) => step.journeyId === row.id)
            .map((step) => ({
                code: step.code as StepCode,
                // Khách không thấy chuyện "cần làm lại": bước đang làm lại hiển thị như đang thực hiện.
                status: toCustomerStepStatus(step.status as StepStatus),
                completedAt: step.completedAt,
                photos: photoRows
                    .filter((photo) => photo.stepId === step.id)
                    .map(({ secureUrl, caption }) => ({ secureUrl, caption })),
            })),
    }));
}

export interface FloristRow {
    id: string;
    fullName: string;
    email: string;
    activeJourneys: number;
}

/** Florist đang hoạt động kèm số hành trình đang phụ trách, để admin chọn người ít việc. */
export async function findFlorists(): Promise<FloristRow[]> {
    const florists = await db
        .select({ id: usersInIdentity.id, fullName: usersInIdentity.fullName, email: usersInIdentity.email })
        .from(usersInIdentity)
        .innerJoin(userRolesInIdentity, eq(userRolesInIdentity.userId, usersInIdentity.id))
        .innerJoin(rolesInIdentity, eq(rolesInIdentity.id, userRolesInIdentity.roleId))
        .where(and(eq(rolesInIdentity.code, 'FLORIST'), eq(usersInIdentity.status, 'ACTIVE')))
        .orderBy(asc(usersInIdentity.fullName), asc(usersInIdentity.id));
    if (florists.length === 0) return [];

    const loads = await db
        .select({ floristId: assignments.floristId, total: count() })
        .from(assignments)
        .innerJoin(journeys, eq(journeys.id, assignments.journeyId))
        .where(
            and(
                isNull(assignments.unassignedAt),
                inArray(journeys.status, ['NOT_STARTED', 'IN_PROGRESS', 'QC_PENDING']),
                inArray(
                    assignments.floristId,
                    florists.map((florist) => florist.id),
                ),
            ),
        )
        .groupBy(assignments.floristId);
    const loadById = new Map(loads.map((load) => [load.floristId, load.total]));

    return florists.map((florist) => ({ ...florist, activeJourneys: loadById.get(florist.id) ?? 0 }));
}

/* ------------------------------------------- Ghi dữ liệu ------------------------------------------- */

export type AssignResult =
    | { status: 'OK' }
    | { status: 'JOURNEY_NOT_FOUND' | 'FLORIST_INVALID' | 'JOURNEY_CLOSED' };

/** Phân công florist cho hành trình (thay người cũ nếu có). Chỉ nhận người dùng đang hoạt động có role FLORIST. */
export async function assignFlorist(
    journeyId: string,
    floristId: string,
    adminId: string,
    note: string | null,
): Promise<AssignResult> {
    return db.transaction(async (tx): Promise<AssignResult> => {
        const [journey] = await tx
            .select({ id: journeys.id, status: journeys.status })
            .from(journeys)
            .where(eq(journeys.id, journeyId))
            .for('update')
            .limit(1);
        if (!journey) return { status: 'JOURNEY_NOT_FOUND' };
        if (journey.status === 'CANCELLED' || journey.status === 'COMPLETED') return { status: 'JOURNEY_CLOSED' };

        const [florist] = await tx
            .select({ id: usersInIdentity.id })
            .from(usersInIdentity)
            .innerJoin(userRolesInIdentity, eq(userRolesInIdentity.userId, usersInIdentity.id))
            .innerJoin(rolesInIdentity, eq(rolesInIdentity.id, userRolesInIdentity.roleId))
            .where(and(eq(usersInIdentity.id, floristId), eq(usersInIdentity.status, 'ACTIVE'), eq(rolesInIdentity.code, 'FLORIST')))
            .limit(1);
        if (!florist) return { status: 'FLORIST_INVALID' };

        const [current] = await tx
            .select({ id: assignments.id, floristId: assignments.floristId })
            .from(assignments)
            .where(and(eq(assignments.journeyId, journeyId), isNull(assignments.unassignedAt)))
            .limit(1);
        if (current?.floristId === floristId) return { status: 'OK' };

        if (current) await tx.update(assignments).set({ unassignedAt: dbNow() }).where(eq(assignments.id, current.id));
        await tx.insert(assignments).values({ journeyId, floristId, assignedBy: adminId, note });
        return { status: 'OK' };
    });
}

/** Bỏ phân công. Không có ai đang phụ trách thì vẫn thành công. */
export async function unassignFlorist(
    journeyId: string,
): Promise<{ status: 'OK' | 'JOURNEY_NOT_FOUND' | 'JOURNEY_CLOSED' }> {
    return db.transaction(async (tx) => {
        const [journey] = await tx
            .select({ id: journeys.id, status: journeys.status })
            .from(journeys)
            .where(eq(journeys.id, journeyId))
            .for('update')
            .limit(1);
        if (!journey) return { status: 'JOURNEY_NOT_FOUND' as const };
        if (journey.status === 'CANCELLED' || journey.status === 'COMPLETED') return { status: 'JOURNEY_CLOSED' as const };

        await tx
            .update(assignments)
            .set({ unassignedAt: dbNow() })
            .where(and(eq(assignments.journeyId, journeyId), isNull(assignments.unassignedAt)));
        return { status: 'OK' as const };
    });
}

export interface AssignmentHistoryRow {
    id: string;
    floristId: string;
    floristName: string;
    assignedById: string | null;
    assignedByName: string | null;
    assignedAt: string;
    /** `null` nếu đây là phân công đang hiệu lực. */
    unassignedAt: string | null;
    note: string | null;
}

/** Lịch sử phân công của hành trình, cũ nhất trước. `null` nếu không có hành trình. */
export async function findAssignmentHistory(journeyId: string): Promise<AssignmentHistoryRow[] | null> {
    const [journey] = await db.select({ id: journeys.id }).from(journeys).where(eq(journeys.id, journeyId)).limit(1);
    if (!journey) return null;

    const florist = alias(usersInIdentity, 'florist_user');
    const admin = alias(usersInIdentity, 'admin_user');
    return db
        .select({
            id: assignments.id,
            floristId: assignments.floristId,
            floristName: florist.fullName,
            assignedById: assignments.assignedBy,
            assignedByName: admin.fullName,
            assignedAt: assignments.assignedAt,
            unassignedAt: assignments.unassignedAt,
            note: assignments.note,
        })
        .from(assignments)
        .innerJoin(florist, eq(florist.id, assignments.floristId))
        .leftJoin(admin, eq(admin.id, assignments.assignedBy))
        .where(eq(assignments.journeyId, journeyId))
        .orderBy(asc(assignments.assignedAt), asc(assignments.id));
}

export interface Actor {
    userId: string;
    isAdmin: boolean;
}

export type ApplyActionResult =
    | { status: 'OK' }
    | { status: 'JOURNEY_NOT_FOUND' | 'FORBIDDEN' | 'PHOTO_REQUIRED' }
    | { status: 'INVALID_TRANSITION'; reason: TransitionFailure }
    /** Tồn nguyên liệu không khớp giữ chỗ nên không thể xuất kho lúc sản xuất; không ghi gì. */
    | { status: 'INVENTORY_MISMATCH'; ingredientId: string | null };

/** Người dùng có làm được trên hành trình này không: admin luôn được, florist chỉ khi đang được phân công. */
async function isAssignedTo(tx: Tx, journeyId: string, userId: string): Promise<boolean> {
    const [row] = await tx
        .select({ id: assignments.id })
        .from(assignments)
        .where(and(eq(assignments.journeyId, journeyId), eq(assignments.floristId, userId), isNull(assignments.unassignedAt)))
        .limit(1);
    return row !== undefined;
}

export interface ApplyActionInput {
    journeyId: string;
    actor: Actor;
    action: StepAction;
    /** Ghi chú của bước, hoặc nhận xét của QC. */
    note: string | null;
    /** Kiểm tra quyền theo từng bước (đưa vào để tách quy tắc khỏi truy cập dữ liệu). */
    canAct: (access: { isAdmin: boolean; isAssignedFlorist: boolean }, step: StepCode) => boolean;
}

/**
 * Thực hiện một hành động trên hành trình trong một transaction: khoá hành trình, kiểm tra quyền, tính bước kế tiếp
 * bằng máy trạng thái, cập nhật các bước và trạng thái hành trình, ghi `quality_checks` khi QC.
 * Florist không được phân công nhận `JOURNEY_NOT_FOUND` để không lộ hành trình của người khác.
 */
export async function applyAction(input: ApplyActionInput): Promise<ApplyActionResult> {
    const { journeyId, actor, action } = input;

    return db.transaction(async (tx): Promise<ApplyActionResult> => {
        // Thứ tự khoá thống nhất với huỷ đơn: dòng đơn trước, hành trình sau (tránh deadlock).
        const [head] = await tx.select({ orderId: journeys.orderId }).from(journeys).where(eq(journeys.id, journeyId)).limit(1);
        if (!head) return { status: 'JOURNEY_NOT_FOUND' };

        const [order] = await tx
            .select({ id: ordersInCommerce.id, orderNumber: ordersInCommerce.orderNumber, status: ordersInCommerce.status })
            .from(ordersInCommerce)
            .where(eq(ordersInCommerce.id, head.orderId))
            .for('update')
            .limit(1);
        if (!order) return { status: 'JOURNEY_NOT_FOUND' };

        const [journey] = await tx
            .select({
                id: journeys.id,
                status: journeys.status,
                startedAt: journeys.startedAt,
                orderItemId: journeys.orderItemId,
                unitNumber: journeys.unitNumber,
            })
            .from(journeys)
            .where(eq(journeys.id, journeyId))
            .for('update')
            .limit(1);
        if (!journey) return { status: 'JOURNEY_NOT_FOUND' };

        const assigned = await isAssignedTo(tx, journeyId, actor.userId);
        if (!actor.isAdmin && !assigned) return { status: 'JOURNEY_NOT_FOUND' };

        const targetStep: StepCode = action.type === 'QC' ? 'QC' : action.step;
        if (!input.canAct({ isAdmin: actor.isAdmin, isAssignedFlorist: assigned }, targetStep)) {
            return { status: 'FORBIDDEN' };
        }

        const stepRows = await tx
            .select({ id: steps.id, code: steps.stepCode, status: steps.status, startedAt: steps.startedAt })
            .from(steps)
            .where(eq(steps.journeyId, journeyId))
            .orderBy(asc(steps.sequenceNo));
        const states = stepRows.map((row) => ({ code: row.code as StepCode, status: row.status as StepStatus }));

        const plan = planTransition(journey.status as JourneyStatus, states, action);
        if (!plan.ok) return { status: 'INVALID_TRANSITION', reason: plan.reason };

        // Mọi kiểm tra có thể từ chối đều chạy trước khi ghi gì, để từ chối thì không để lại thay đổi nào.
        if (action.type === 'COMPLETE' && action.step === PHOTO_REQUIRED_STEP) {
            const stepRow = stepRows.find((row) => row.code === PHOTO_REQUIRED_STEP)!;
            const [photoCount] = await tx.select({ total: count() }).from(photos).where(eq(photos.stepId, stepRow.id));
            if ((photoCount?.total ?? 0) < 1) return { status: 'PHOTO_REQUIRED' };
        }
        // Hoàn thành PREPARING = nguyên liệu đã được lấy ra: xuất kho tại đây, SHIPPING sẽ không xuất lại.
        if (action.type === 'COMPLETE' && action.step === 'PREPARING') {
            const consumed = await consumeOrderItemIngredients(tx, order, journey.orderItemId, actor.userId);
            if (consumed.status !== 'OK') return { status: 'INVENTORY_MISMATCH', ingredientId: consumed.ingredientId };
        }

        const at = now();
        for (const update of plan.updates) {
            const row = stepRows.find((candidate) => candidate.code === update.code)!;
            const noteApplies = action.type !== 'QC' && update.code === action.step && input.note !== null;
            await tx
                .update(steps)
                .set({
                    status: update.status,
                    startedAt: update.status === 'IN_PROGRESS' && row.startedAt === null ? at : row.startedAt,
                    completedAt: update.status === 'COMPLETED' ? at : null,
                    updatedBy: actor.userId,
                    updatedAt: at,
                    ...(noteApplies ? { note: input.note } : {}),
                })
                .where(eq(steps.id, row.id));
        }

        if (action.type === 'QC') {
            const qcStep = stepRows.find((row) => row.code === 'QC')!;
            const [attempts] = await tx.select({ total: count() }).from(qualityChecks).where(eq(qualityChecks.stepId, qcStep.id));
            await tx.insert(qualityChecks).values({
                stepId: qcStep.id,
                reviewerId: actor.userId,
                result: action.result,
                remarks: input.note,
                attemptNumber: (attempts?.total ?? 0) + 1,
            });
        }

        await tx
            .update(journeys)
            .set({
                status: plan.journeyStatus,
                startedAt: journey.startedAt ?? at,
                completedAt: plan.journeyStatus === 'COMPLETED' ? at : null,
                updatedAt: at,
            })
            .where(eq(journeys.id, journeyId));

        // Đồng bộ sang đơn: bó đầu tiên bắt đầu làm thì đơn sang PROCESSING; sự kiện của bó ghi vào lịch sử đơn.
        let orderStatus = order.status;
        if (action.type === 'START' && order.status === 'CONFIRMED') {
            await tx.update(ordersInCommerce).set({ status: 'PROCESSING', updatedAt: at }).where(eq(ordersInCommerce.id, order.id));
            await tx.insert(orderStatusHistoriesInCommerce).values({
                orderId: order.id,
                fromStatus: 'CONFIRMED',
                toStatus: 'PROCESSING',
                changedBy: actor.userId,
                reason: `Bắt đầu làm hoa (bó ${journey.unitNumber})`,
            });
            orderStatus = 'PROCESSING';
        }
        const event = describeJourneyEvent(action, journey.unitNumber, input.note);
        if (event !== null) {
            await tx.insert(orderStatusHistoriesInCommerce).values({
                orderId: order.id,
                fromStatus: orderStatus,
                toStatus: orderStatus,
                changedBy: actor.userId,
                reason: event,
            });
        }

        return { status: 'OK' };
    });
}

export type AddPhotoAccess =
    | { status: 'OK'; stepId: string }
    | { status: 'JOURNEY_NOT_FOUND' | 'FORBIDDEN' | 'JOURNEY_CLOSED' | 'STEP_NOT_FOUND' | 'PHOTO_LIMIT' };

/** Kiểm tra quyền tải ảnh cho một bước trước khi gọi dịch vụ lưu ảnh. */
export async function checkPhotoAccess(
    journeyId: string,
    stepCode: StepCode,
    actor: Actor,
    canAct: ApplyActionInput['canAct'],
): Promise<AddPhotoAccess> {
    return db.transaction(async (tx): Promise<AddPhotoAccess> => {
        const [journey] = await tx.select({ id: journeys.id, status: journeys.status }).from(journeys).where(eq(journeys.id, journeyId)).limit(1);
        if (!journey) return { status: 'JOURNEY_NOT_FOUND' };

        const assigned = await isAssignedTo(tx, journeyId, actor.userId);
        if (!actor.isAdmin && !assigned) return { status: 'JOURNEY_NOT_FOUND' };
        if (!canAct({ isAdmin: actor.isAdmin, isAssignedFlorist: assigned }, stepCode)) return { status: 'FORBIDDEN' };
        if (journey.status === 'CANCELLED') return { status: 'JOURNEY_CLOSED' };

        const [step] = await tx
            .select({ id: steps.id })
            .from(steps)
            .where(and(eq(steps.journeyId, journeyId), eq(steps.stepCode, stepCode)))
            .limit(1);
        if (!step) return { status: 'STEP_NOT_FOUND' };

        const [existing] = await tx.select({ total: count() }).from(photos).where(eq(photos.stepId, step.id));
        if ((existing?.total ?? 0) >= MAX_PHOTOS_PER_STEP) return { status: 'PHOTO_LIMIT' };

        return { status: 'OK', stepId: step.id };
    });
}

export type PhotoChange = { type: 'DELETE' } | { type: 'VISIBILITY'; isPublic: boolean };

export type PhotoMutationResult =
    | { status: 'OK'; publicId: string }
    | { status: 'JOURNEY_NOT_FOUND' | 'FORBIDDEN' | 'JOURNEY_CLOSED' };

/**
 * Xoá ảnh hoặc đổi cờ công khai trong một transaction có khoá hành trình. Florist chỉ trên ảnh của bước mình
 * được làm và hành trình mình phụ trách; hành trình đã xong hoặc đã huỷ thì từ chối. Sau khi QC duyệt, chỉ admin được xoá.
 * Trả `publicId` để người gọi xoá ảnh trên Cloudinary sau khi transaction thành công.
 */
export async function mutatePhoto(input: {
    journeyId: string;
    photoId: string;
    actor: Actor;
    change: PhotoChange;
    canAct: ApplyActionInput['canAct'];
}): Promise<PhotoMutationResult> {
    const { journeyId, actor } = input;

    return db.transaction(async (tx): Promise<PhotoMutationResult> => {
        const [journey] = await tx
            .select({ id: journeys.id, status: journeys.status })
            .from(journeys)
            .where(eq(journeys.id, journeyId))
            .for('update')
            .limit(1);
        if (!journey) return { status: 'JOURNEY_NOT_FOUND' };

        const assigned = await isAssignedTo(tx, journeyId, actor.userId);
        if (!actor.isAdmin && !assigned) return { status: 'JOURNEY_NOT_FOUND' };

        const [photo] = await tx
            .select({ id: photos.id, publicId: photos.cloudinaryPublicId, stepCode: steps.stepCode })
            .from(photos)
            .innerJoin(steps, eq(steps.id, photos.stepId))
            .where(and(eq(photos.id, input.photoId), eq(steps.journeyId, journeyId)))
            .limit(1);
        if (!photo) return { status: 'JOURNEY_NOT_FOUND' };

        if (!input.canAct({ isAdmin: actor.isAdmin, isAssignedFlorist: assigned }, photo.stepCode as StepCode)) {
            return { status: 'FORBIDDEN' };
        }
        if (journey.status === 'CANCELLED' || journey.status === 'COMPLETED') return { status: 'JOURNEY_CLOSED' };

        if (input.change.type === 'DELETE') {
            const [qc] = await tx
                .select({ status: steps.status })
                .from(steps)
                .where(and(eq(steps.journeyId, journeyId), eq(steps.stepCode, 'QC')))
                .limit(1);
            if (!canDeletePhoto({ isAdmin: actor.isAdmin, qcApproved: qc?.status === 'COMPLETED' })) {
                return { status: 'FORBIDDEN' };
            }
            await tx.delete(photos).where(eq(photos.id, photo.id));
        } else {
            await tx.update(photos).set({ isPublic: input.change.isPublic }).where(eq(photos.id, photo.id));
        }

        return { status: 'OK', publicId: photo.publicId };
    });
}

export async function insertPhoto(input: {
    stepId: string;
    publicId: string;
    secureUrl: string;
    caption: string | null;
    isPublic: boolean;
    uploadedBy: string;
}): Promise<void> {
    await db.insert(photos).values({
        stepId: input.stepId,
        cloudinaryPublicId: input.publicId,
        secureUrl: input.secureUrl,
        caption: input.caption,
        isPublic: input.isPublic,
        uploadedBy: input.uploadedBy,
    });
}
