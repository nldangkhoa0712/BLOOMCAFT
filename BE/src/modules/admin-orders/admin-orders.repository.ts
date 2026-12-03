import { and, asc, count, desc, eq, gte, ilike, inArray, lte, or, sql, type SQL } from 'drizzle-orm';
import { db } from '../../configs/db';
import {
    finishedGoodsInventoryInInventory,
    inventoryBalancesInInventory,
    inventoryReservationsInInventory,
    inventoryTransactionsInInventory,
    orderItemsInCommerce,
    orderStatusHistoriesInCommerce,
    ordersInCommerce,
    usersInIdentity,
} from '../../db/drizzle/schema';
import { containsPattern } from '../../utils/sql-like';
import { normalizePhone } from '../../utils/phone';
import type { Tx } from '../addresses/addresses.repository';
import { fromThousandths, toThousandths } from '../admin-ingredients/admin-ingredients.rules';
import {
    cancelJourneysForOrder,
    countUnshippableJourneys,
    createJourneysForOrder,
} from '../fulfillment/fulfillment.repository';
import {
    findItemsOfOrders,
    releaseActiveReservations,
    type OrderItemRow,
} from '../orders/orders.repository';
import { deliveryDateRange, isDeliveryDateAllowed } from '../orders/orders.rules';
import { isPaymentBlockingConfirmation } from '../payments/payments.rules';
import {
    canAdminEditDelivery,
    describeDeliveryChange,
    findReservationShortfalls,
    isSameShippingAddress,
    isValidTransition,
    paymentStatusAfter,
    readShippingAddress,
    type OrderStatus,
    type RequiredReservation,
    type ReservationShortfall,
    type ShippingAddress,
} from './admin-orders.rules';
import type { AdminOrderListQuery } from './admin-orders.schema';

const now = (): string => new Date().toISOString();

export interface AdminOrderRow {
    id: string;
    orderNumber: string;
    status: string;
    paymentStatus: string;
    paymentMethod: string;
    totalAmount: string;
    deliveryDate: string;
    createdAt: string;
    recipientName: string;
    recipientPhone: string;
    customerEmail: string;
}

export interface AdminOrderDetailRow extends AdminOrderRow {
    shippingAddress: unknown;
    deliveryNote: string | null;
    subtotal: string;
    shippingFee: string;
    discountAmount: string;
    customerId: string;
    customerName: string;
}

export interface AdminOrderHistoryRow {
    fromStatus: string | null;
    toStatus: string;
    reason: string | null;
    createdAt: string;
    changedById: string | null;
    changedByName: string | null;
}

const summaryColumns = {
    id: ordersInCommerce.id,
    orderNumber: ordersInCommerce.orderNumber,
    status: ordersInCommerce.status,
    paymentStatus: ordersInCommerce.paymentStatus,
    paymentMethod: ordersInCommerce.paymentMethod,
    totalAmount: ordersInCommerce.totalAmount,
    deliveryDate: ordersInCommerce.deliveryDate,
    createdAt: ordersInCommerce.createdAt,
    recipientName: ordersInCommerce.recipientName,
    recipientPhone: ordersInCommerce.recipientPhone,
    customerEmail: usersInIdentity.email,
};

function buildConditions(query: AdminOrderListQuery): SQL | undefined {
    const conditions: SQL[] = [];

    if (query.status) conditions.push(eq(ordersInCommerce.status, query.status));
    if (query.paymentStatus) conditions.push(eq(ordersInCommerce.paymentStatus, query.paymentStatus));
    if (query.deliveryFrom) conditions.push(gte(ordersInCommerce.deliveryDate, query.deliveryFrom));
    if (query.deliveryTo) conditions.push(lte(ordersInCommerce.deliveryDate, query.deliveryTo));

    if (query.search) {
        // SĐT lưu dạng đã chuẩn hóa (không khoảng trắng), nên so khớp thêm bản chuẩn hóa của ô tìm kiếm.
        const phone = normalizePhone(query.search);
        const searchCondition = or(
            ilike(ordersInCommerce.orderNumber, containsPattern(query.search)),
            ilike(ordersInCommerce.recipientName, containsPattern(query.search)),
            ilike(ordersInCommerce.recipientPhone, containsPattern(phone)),
        );
        if (searchCondition) conditions.push(searchCondition);
    }

    return conditions.length > 0 ? and(...conditions) : undefined;
}

export async function findAdminOrders(
    query: AdminOrderListQuery,
): Promise<{ rows: AdminOrderRow[]; itemCounts: Map<string, number>; total: number }> {
    const where = buildConditions(query);

    const [totalRow] = await db.select({ total: count() }).from(ordersInCommerce).where(where);

    const rows = await db
        .select(summaryColumns)
        .from(ordersInCommerce)
        .innerJoin(usersInIdentity, eq(usersInIdentity.id, ordersInCommerce.userId))
        .where(where)
        .orderBy(desc(ordersInCommerce.createdAt), asc(ordersInCommerce.id))
        .limit(query.limit)
        .offset((query.page - 1) * query.limit);

    const itemCounts = new Map<string, number>();
    if (rows.length > 0) {
        const counts = await db
            .select({
                orderId: orderItemsInCommerce.orderId,
                quantity: sql<number>`coalesce(sum(${orderItemsInCommerce.quantity}), 0)::int`,
            })
            .from(orderItemsInCommerce)
            .where(
                inArray(
                    orderItemsInCommerce.orderId,
                    rows.map((row) => row.id),
                ),
            )
            .groupBy(orderItemsInCommerce.orderId);
        for (const entry of counts) itemCounts.set(entry.orderId, entry.quantity);
    }

    return { rows, itemCounts, total: totalRow?.total ?? 0 };
}

export async function findAdminOrderDetail(orderId: string): Promise<{
    order: AdminOrderDetailRow;
    items: OrderItemRow[];
    history: AdminOrderHistoryRow[];
} | null> {
    const [order] = await db
        .select({
            ...summaryColumns,
            shippingAddress: ordersInCommerce.shippingAddress,
            deliveryNote: ordersInCommerce.deliveryNote,
            subtotal: ordersInCommerce.subtotal,
            shippingFee: ordersInCommerce.shippingFee,
            discountAmount: ordersInCommerce.discountAmount,
            customerId: usersInIdentity.id,
            customerName: usersInIdentity.fullName,
        })
        .from(ordersInCommerce)
        .innerJoin(usersInIdentity, eq(usersInIdentity.id, ordersInCommerce.userId))
        .where(eq(ordersInCommerce.id, orderId))
        .limit(1);
    if (!order) return null;

    const items = await findItemsOfOrders([orderId]);

    const history = await db
        .select({
            fromStatus: orderStatusHistoriesInCommerce.fromStatus,
            toStatus: orderStatusHistoriesInCommerce.toStatus,
            reason: orderStatusHistoriesInCommerce.reason,
            createdAt: orderStatusHistoriesInCommerce.createdAt,
            changedById: orderStatusHistoriesInCommerce.changedBy,
            changedByName: usersInIdentity.fullName,
        })
        .from(orderStatusHistoriesInCommerce)
        .leftJoin(usersInIdentity, eq(usersInIdentity.id, orderStatusHistoriesInCommerce.changedBy))
        .where(eq(orderStatusHistoriesInCommerce.orderId, orderId))
        .orderBy(asc(orderStatusHistoriesInCommerce.createdAt), asc(orderStatusHistoriesInCommerce.id));

    return { order, items, history };
}

export type ChangeStatusResult =
    | { status: 'OK' }
    | { status: 'ORDER_NOT_FOUND' }
    | { status: 'INVALID_TRANSITION'; currentStatus: string }
    | { status: 'INVENTORY_MISMATCH'; productId: string | null; ingredientId: string | null }
    | { status: 'JOURNEYS_NOT_READY'; pending: number }
    | { status: 'PAYMENT_REQUIRED' }
    | { status: 'RESERVATION_MISSING'; shortfalls: ReservationShortfall[] };

/**
 * Xuất kho nguyên liệu của bó hoa thiết kế bằng AI: giảm `on_hand_qty` và `reserved_qty`, ghi sổ OUT, chuyển
 * reservation sang `CONSUMED`. Số lượng là `numeric(12,3)` nên so sánh bằng đơn vị nghìn (số nguyên).
 */
async function consumeIngredientReservations(
    tx: Tx,
    order: { id: string; orderNumber: string },
    adminId: string,
    lines: Array<{ id: string; ingredientId: string; quantity: string }>,
): Promise<{ status: 'OK' } | { status: 'INVENTORY_MISMATCH'; productId: string | null; ingredientId: string | null }> {
    const balanceRows = await tx
        .select({
            ingredientId: inventoryBalancesInInventory.ingredientId,
            onHandQty: inventoryBalancesInInventory.onHandQty,
            reservedQty: inventoryBalancesInInventory.reservedQty,
        })
        .from(inventoryBalancesInInventory)
        .where(
            inArray(
                inventoryBalancesInInventory.ingredientId,
                lines.map((line) => line.ingredientId),
            ),
        )
        .orderBy(asc(inventoryBalancesInInventory.ingredientId))
        .for('update');
    const balanceByIngredient = new Map(balanceRows.map((row) => [row.ingredientId, row]));

    for (const line of lines) {
        const balance = balanceByIngredient.get(line.ingredientId);
        const needed = toThousandths(line.quantity);
        if (!balance || toThousandths(balance.reservedQty) < needed || toThousandths(balance.onHandQty) < needed) {
            return { status: 'INVENTORY_MISMATCH', productId: null, ingredientId: line.ingredientId };
        }
    }

    for (const line of [...lines].sort((a, b) => a.ingredientId.localeCompare(b.ingredientId))) {
        await tx
            .update(inventoryBalancesInInventory)
            .set({
                onHandQty: sql`${inventoryBalancesInInventory.onHandQty} - ${line.quantity}::numeric`,
                reservedQty: sql`${inventoryBalancesInInventory.reservedQty} - ${line.quantity}::numeric`,
                updatedAt: now(),
            })
            .where(eq(inventoryBalancesInInventory.ingredientId, line.ingredientId));
    }

    await tx.insert(inventoryTransactionsInInventory).values(
        lines.map((line) => ({
            ingredientId: line.ingredientId,
            transactionType: 'OUT',
            quantityDelta: fromThousandths(-toThousandths(line.quantity)),
            referenceType: 'ORDER',
            referenceId: order.id,
            note: `Xuất nguyên liệu cho đơn ${order.orderNumber}`,
            createdBy: adminId,
        })),
    );

    await tx
        .update(inventoryReservationsInInventory)
        .set({ status: 'CONSUMED', updatedAt: now() })
        .where(
            inArray(
                inventoryReservationsInInventory.id,
                lines.map((line) => line.id),
            ),
        );

    return { status: 'OK' };
}

/**
 * Đơn sang SHIPPING: xuất kho thật. Giảm cả `on_hand_qty` và `reserved_qty`, chuyển reservation
 * `ACTIVE` sang `CONSUMED` và ghi sổ `inventory_transactions` loại OUT cho từng sản phẩm thành phẩm
 * và từng nguyên liệu của bó hoa thiết kế bằng AI.
 * Trả `INVENTORY_MISMATCH` (không ghi gì) nếu dữ liệu tồn lệch so với đơn.
 */
async function consumeReservations(
    tx: Tx,
    order: { id: string; orderNumber: string },
    adminId: string,
): Promise<{ status: 'OK' } | { status: 'INVENTORY_MISMATCH'; productId: string | null; ingredientId: string | null }> {
    const reservations = await tx
        .select({
            id: inventoryReservationsInInventory.id,
            productId: inventoryReservationsInInventory.productId,
            ingredientId: inventoryReservationsInInventory.ingredientId,
            quantity: inventoryReservationsInInventory.quantity,
        })
        .from(inventoryReservationsInInventory)
        .where(
            and(
                eq(inventoryReservationsInInventory.orderId, order.id),
                eq(inventoryReservationsInInventory.status, 'ACTIVE'),
            ),
        )
        .orderBy(asc(inventoryReservationsInInventory.productId), asc(inventoryReservationsInInventory.ingredientId))
        .for('update');

    const ingredientLines = reservations.flatMap((reservation) =>
        reservation.ingredientId === null
            ? []
            : [{ id: reservation.id, ingredientId: reservation.ingredientId, quantity: reservation.quantity }],
    );
    if (ingredientLines.length > 0) {
        const consumed = await consumeIngredientReservations(tx, order, adminId, ingredientLines);
        if (consumed.status !== 'OK') return consumed;
    }

    const lines = reservations.flatMap((reservation) =>
        reservation.productId === null
            ? []
            : [{ id: reservation.id, productId: reservation.productId, quantity: Number(reservation.quantity) }],
    );
    if (lines.length === 0) return { status: 'OK' };

    const stockRows = await tx
        .select({
            productId: finishedGoodsInventoryInInventory.productId,
            onHandQty: finishedGoodsInventoryInInventory.onHandQty,
            reservedQty: finishedGoodsInventoryInInventory.reservedQty,
        })
        .from(finishedGoodsInventoryInInventory)
        .where(
            inArray(
                finishedGoodsInventoryInInventory.productId,
                lines.map((line) => line.productId),
            ),
        )
        .orderBy(asc(finishedGoodsInventoryInInventory.productId))
        .for('update');
    const stockByProduct = new Map(stockRows.map((row) => [row.productId, row]));

    for (const line of lines) {
        const stock = stockByProduct.get(line.productId);
        if (!stock || stock.reservedQty < line.quantity || stock.onHandQty < line.quantity) {
            return { status: 'INVENTORY_MISMATCH', productId: line.productId, ingredientId: null };
        }
    }

    for (const line of lines) {
        await tx
            .update(finishedGoodsInventoryInInventory)
            .set({
                onHandQty: sql`${finishedGoodsInventoryInInventory.onHandQty} - ${line.quantity}`,
                reservedQty: sql`${finishedGoodsInventoryInInventory.reservedQty} - ${line.quantity}`,
                updatedAt: now(),
            })
            .where(eq(finishedGoodsInventoryInInventory.productId, line.productId));
    }

    await tx.insert(inventoryTransactionsInInventory).values(
        lines.map((line) => ({
            productId: line.productId,
            transactionType: 'OUT',
            quantityDelta: String(-line.quantity),
            referenceType: 'ORDER',
            referenceId: order.id,
            note: `Xuất kho giao đơn ${order.orderNumber}`,
            createdBy: adminId,
        })),
    );

    await tx
        .update(inventoryReservationsInInventory)
        .set({ status: 'CONSUMED', updatedAt: now() })
        .where(
            inArray(
                inventoryReservationsInInventory.id,
                lines.map((line) => line.id),
            ),
        );

    return { status: 'OK' };
}

export type ChangeDeliveryResult =
    | { status: 'OK' }
    | { status: 'ORDER_NOT_FOUND' }
    | { status: 'NOT_EDITABLE'; currentStatus: string }
    | { status: 'INVALID_DELIVERY_DATE'; minDeliveryDate: string; maxDeliveryDate: string }
    | { status: 'NO_CHANGES' };

export interface DeliveryChange {
    address?: ShippingAddress | undefined;
    deliveryDate?: string | undefined;
    reason: string;
}

/**
 * Sửa địa chỉ và/hoặc ngày giao trong một transaction: khóa dòng đơn, kiểm tra trạng thái, cập nhật bản chụp địa chỉ
 * cùng hai cột tên và SĐT người nhận (dùng để tìm kiếm), rồi ghi lịch sử (trạng thái đầu bằng trạng thái cuối).
 */
export async function changeOrderDelivery(
    adminId: string,
    orderId: string,
    change: DeliveryChange,
    at: Date,
): Promise<ChangeDeliveryResult> {
    return db.transaction(async (tx): Promise<ChangeDeliveryResult> => {
        const [order] = await tx
            .select({
                status: ordersInCommerce.status,
                shippingAddress: ordersInCommerce.shippingAddress,
                deliveryDate: ordersInCommerce.deliveryDate,
            })
            .from(ordersInCommerce)
            .where(eq(ordersInCommerce.id, orderId))
            .for('update')
            .limit(1);
        if (!order) return { status: 'ORDER_NOT_FOUND' };

        // Kiểm tra sau khi đã khóa: nếu đơn vừa được chuyển sang đang giao thì từ chối.
        if (!canAdminEditDelivery(order.status)) return { status: 'NOT_EDITABLE', currentStatus: order.status };

        const currentAddress = readShippingAddress(order.shippingAddress);
        const addressChanged =
            change.address !== undefined &&
            (currentAddress === null || !isSameShippingAddress(currentAddress, change.address));
        const dateChanged = change.deliveryDate !== undefined && change.deliveryDate !== order.deliveryDate;

        if (!addressChanged && !dateChanged) return { status: 'NO_CHANGES' };

        // Chỉ kiểm tra khoảng ngày khi thật sự đổi ngày: ngày cũ có thể đã nằm ngoài khoảng mới.
        if (dateChanged && !isDeliveryDateAllowed(change.deliveryDate!, at)) {
            const range = deliveryDateRange(at);
            return { status: 'INVALID_DELIVERY_DATE', minDeliveryDate: range.min, maxDeliveryDate: range.max };
        }

        const nextAddress = addressChanged ? change.address! : currentAddress;
        const nextDate = dateChanged ? change.deliveryDate! : order.deliveryDate;

        await tx
            .update(ordersInCommerce)
            .set({
                ...(addressChanged
                    ? {
                          shippingAddress: change.address!,
                          recipientName: change.address!.recipientName,
                          recipientPhone: change.address!.recipientPhone,
                      }
                    : {}),
                deliveryDate: nextDate,
                updatedAt: now(),
            })
            .where(eq(ordersInCommerce.id, orderId));

        await tx.insert(orderStatusHistoriesInCommerce).values({
            orderId,
            fromStatus: order.status,
            toStatus: order.status,
            changedBy: adminId,
            reason: describeDeliveryChange({
                reason: change.reason,
                before: { address: currentAddress, deliveryDate: order.deliveryDate },
                after: { address: nextAddress, deliveryDate: nextDate },
            }),
        });

        return { status: 'OK' };
    });
}

/**
 * Đối chiếu nhu cầu giữ chỗ của đơn (sản phẩm thường theo `quantity`, bó hoa AI theo bản chụp công thức × `quantity`)
 * với tổng reservation `ACTIVE`. Trả các mục thiếu; rỗng nghĩa là đủ.
 */
async function findOrderReservationShortfalls(tx: Tx, orderId: string): Promise<ReservationShortfall[]> {
    const items = await tx
        .select({
            productId: orderItemsInCommerce.productId,
            quantity: orderItemsInCommerce.quantity,
            recipeSnapshot: orderItemsInCommerce.recipeSnapshot,
        })
        .from(orderItemsInCommerce)
        .where(eq(orderItemsInCommerce.orderId, orderId));

    const required: RequiredReservation[] = [];
    for (const item of items) {
        if (item.productId !== null) {
            required.push({ key: `p:${item.productId}`, thousandths: item.quantity * 1000 });
            continue;
        }
        const snapshot = item.recipeSnapshot as { items?: Array<{ ingredientId?: string; quantity?: string }> } | null;
        for (const line of snapshot?.items ?? []) {
            if (!line.ingredientId || line.quantity === undefined) continue;
            required.push({ key: `i:${line.ingredientId}`, thousandths: toThousandths(line.quantity) * item.quantity });
        }
    }
    if (required.length === 0) return [];

    const reservations = await tx
        .select({
            productId: inventoryReservationsInInventory.productId,
            ingredientId: inventoryReservationsInInventory.ingredientId,
            quantity: inventoryReservationsInInventory.quantity,
        })
        .from(inventoryReservationsInInventory)
        .where(
            and(
                eq(inventoryReservationsInInventory.orderId, orderId),
                eq(inventoryReservationsInInventory.status, 'ACTIVE'),
            ),
        );
    const active: RequiredReservation[] = reservations.map((reservation) => ({
        key: reservation.productId !== null ? `p:${reservation.productId}` : `i:${reservation.ingredientId}`,
        thousandths: toThousandths(reservation.quantity),
    }));

    return findReservationShortfalls(required, active);
}

/** Đổi trạng thái đơn trong một transaction: khóa dòng đơn, kiểm tra bước hợp lệ, xử lý tồn, ghi lịch sử. */
export async function changeOrderStatus(
    adminId: string,
    orderId: string,
    target: OrderStatus,
    reason: string | null,
): Promise<ChangeStatusResult> {
    return db.transaction(async (tx): Promise<ChangeStatusResult> => {
        const [order] = await tx
            .select({
                id: ordersInCommerce.id,
                orderNumber: ordersInCommerce.orderNumber,
                status: ordersInCommerce.status,
                paymentMethod: ordersInCommerce.paymentMethod,
                paymentStatus: ordersInCommerce.paymentStatus,
            })
            .from(ordersInCommerce)
            .where(eq(ordersInCommerce.id, orderId))
            .for('update')
            .limit(1);
        if (!order) return { status: 'ORDER_NOT_FOUND' };

        // Kiểm tra sau khi đã khóa: hai admin bấm cùng lúc thì người sau thấy trạng thái mới và bị từ chối.
        if (!isValidTransition(order.status, target)) {
            return { status: 'INVALID_TRANSITION', currentStatus: order.status };
        }

        // Đơn VNPay chưa trả tiền thì chưa được bắt đầu làm hoa.
        if (isPaymentBlockingConfirmation(target, order)) return { status: 'PAYMENT_REQUIRED' };

        // Xác nhận và xuất kho đều cần giữ chỗ còn nguyên: thiếu thì dừng, admin xử lý (thường là huỷ đơn).
        if (target === 'CONFIRMED' || target === 'SHIPPING') {
            const shortfalls = await findOrderReservationShortfalls(tx, orderId);
            if (shortfalls.length > 0) return { status: 'RESERVATION_MISSING', shortfalls };
        }

        if (target === 'SHIPPING') {
            // Đơn có hành trình hoa thì mọi bó phải đã sẵn sàng (đơn cũ không có hành trình thì không bị chặn).
            const pending = await countUnshippableJourneys(tx, orderId);
            if (pending > 0) return { status: 'JOURNEYS_NOT_READY', pending };

            const consumed = await consumeReservations(tx, order, adminId);
            if (consumed.status !== 'OK') return consumed;
        }
        if (target === 'CANCELLED') {
            await releaseActiveReservations(tx, orderId);
            await cancelJourneysForOrder(tx, orderId);
        }
        // Xác nhận đơn là lúc bắt đầu làm hoa: tạo hành trình cho từng bó.
        if (target === 'CONFIRMED') await createJourneysForOrder(tx, orderId);

        await tx
            .update(ordersInCommerce)
            .set({
                status: target,
                paymentStatus: paymentStatusAfter(target, order.paymentMethod, order.paymentStatus),
                updatedAt: now(),
            })
            .where(eq(ordersInCommerce.id, orderId));

        await tx.insert(orderStatusHistoriesInCommerce).values({
            orderId,
            fromStatus: order.status,
            toStatus: target,
            changedBy: adminId,
            reason,
        });

        return { status: 'OK' };
    });
}
