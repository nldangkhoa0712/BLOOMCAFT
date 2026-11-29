import { and, asc, count, desc, eq, gte, ilike, inArray, lte, or, sql, type SQL } from 'drizzle-orm';
import { db } from '../../configs/db';
import {
    finishedGoodsInventoryInInventory,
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
import {
    findItemsOfOrders,
    releaseActiveReservations,
    type OrderItemRow,
} from '../orders/orders.repository';
import { isValidTransition, paymentStatusAfter, type OrderStatus } from './admin-orders.rules';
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
    | { status: 'INVENTORY_MISMATCH'; productId: string };

/**
 * Đơn sang SHIPPING: xuất kho thật. Giảm cả `on_hand_qty` và `reserved_qty`, chuyển reservation
 * `ACTIVE` sang `CONSUMED` và ghi sổ `inventory_transactions` loại OUT cho từng sản phẩm.
 * Trả `INVENTORY_MISMATCH` (không ghi gì) nếu dữ liệu tồn lệch so với đơn.
 */
async function consumeReservations(
    tx: Tx,
    order: { id: string; orderNumber: string },
    adminId: string,
): Promise<{ status: 'OK' } | { status: 'INVENTORY_MISMATCH'; productId: string }> {
    const reservations = await tx
        .select({
            id: inventoryReservationsInInventory.id,
            productId: inventoryReservationsInInventory.productId,
            quantity: inventoryReservationsInInventory.quantity,
        })
        .from(inventoryReservationsInInventory)
        .where(
            and(
                eq(inventoryReservationsInInventory.orderId, order.id),
                eq(inventoryReservationsInInventory.status, 'ACTIVE'),
            ),
        )
        .orderBy(asc(inventoryReservationsInInventory.productId))
        .for('update');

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
            return { status: 'INVENTORY_MISMATCH', productId: line.productId };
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

        if (target === 'SHIPPING') {
            const consumed = await consumeReservations(tx, order, adminId);
            if (consumed.status !== 'OK') return consumed;
        }
        if (target === 'CANCELLED') await releaseActiveReservations(tx, orderId);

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
