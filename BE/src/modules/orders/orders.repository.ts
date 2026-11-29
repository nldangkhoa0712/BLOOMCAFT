import { and, asc, count, desc, eq, inArray, sql } from 'drizzle-orm';
import { db } from '../../configs/db';
import {
    cartItemsInCommerce,
    cartsInCommerce,
    finishedGoodsInventoryInInventory,
    inventoryReservationsInInventory,
    orderItemsInCommerce,
    orderStatusHistoriesInCommerce,
    ordersInCommerce,
    productImagesInCatalog,
    productsInCatalog,
} from '../../db/drizzle/schema';
import { isUniqueViolation } from '../../utils/db-error';
import { findAddressForUser, insertAddress, type Tx } from '../addresses/addresses.repository';
import type { AddressFields } from '../addresses/addresses.schema';
import { availableQuantity } from '../cart/cart.rules';
import {
    ORDER_NUMBER_MAX_ATTEMPTS,
    computeTotals,
    findStockIssues,
    fromMinor,
    generateOrderNumber,
    subtotalMinorOf,
    toMinor,
    type OrderLineInput,
    type StockIssue,
} from './orders.rules';

const now = (): string => new Date().toISOString();

export interface ShippingAddressSnapshot {
    recipientName: string;
    recipientPhone: string;
    province: string;
    ward: string | null;
    addressLine: string;
}

export type AddressSource =
    | { kind: 'saved'; addressId: string }
    | { kind: 'new'; value: AddressFields; save: boolean };

export interface CreateOrderParams {
    userId: string;
    address: AddressSource;
    deliveryDate: string;
    deliveryNote: string | null;
    now: Date;
}

export type CreateOrderResult =
    | { status: 'OK'; orderId: string }
    | { status: 'CART_EMPTY' }
    | { status: 'ADDRESS_NOT_FOUND' }
    | { status: 'STOCK_ISSUES'; issues: StockIssue[] }
    | { status: 'ORDER_NUMBER_EXHAUSTED' };

/**
 * Tạo đơn trong một transaction: khóa giỏ, khóa dòng tồn kho theo thứ tự id (tránh deadlock giữa
 * các đơn đồng thời), kiểm tra lại giá và tồn, ghi đơn, giữ tồn rồi xóa giỏ.
 */
export async function createOrder(params: CreateOrderParams): Promise<CreateOrderResult> {
    const { userId } = params;

    return db.transaction(async (tx): Promise<CreateOrderResult> => {
        const [cart] = await tx
            .select({ id: cartsInCommerce.id })
            .from(cartsInCommerce)
            .where(eq(cartsInCommerce.userId, userId))
            .for('update')
            .limit(1);
        if (!cart) return { status: 'CART_EMPTY' };

        const lineRows = await tx
            .select({
                productId: productsInCatalog.id,
                sku: productsInCatalog.sku,
                slug: productsInCatalog.slug,
                name: productsInCatalog.name,
                price: productsInCatalog.sellingPrice,
                status: productsInCatalog.status,
                deletedAt: productsInCatalog.deletedAt,
                quantity: cartItemsInCommerce.quantity,
            })
            .from(cartItemsInCommerce)
            .innerJoin(productsInCatalog, eq(productsInCatalog.id, cartItemsInCommerce.productId))
            .where(eq(cartItemsInCommerce.cartId, cart.id))
            .orderBy(asc(productsInCatalog.id));
        if (lineRows.length === 0) return { status: 'CART_EMPTY' };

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
                    lineRows.map((row) => row.productId),
                ),
            )
            .orderBy(asc(finishedGoodsInventoryInInventory.productId))
            .for('update');
        const stockByProduct = new Map(stockRows.map((row) => [row.productId, row]));

        const lines = lineRows.map((row): OrderLineInput & { sku: string; slug: string } => {
            const stock = stockByProduct.get(row.productId);
            return {
                productId: row.productId,
                sku: row.sku,
                slug: row.slug,
                name: row.name,
                price: row.price,
                quantity: row.quantity,
                productActive: row.status === 'ACTIVE' && row.deletedAt === null,
                available: availableQuantity(stock?.onHandQty, stock?.reservedQty),
            };
        });

        const issues = findStockIssues(lines);
        if (issues.length > 0) return { status: 'STOCK_ISSUES', issues };

        let snapshot: ShippingAddressSnapshot;
        if (params.address.kind === 'saved') {
            const saved = await findAddressForUser(tx, userId, params.address.addressId);
            if (!saved) return { status: 'ADDRESS_NOT_FOUND' };
            snapshot = {
                recipientName: saved.recipientName,
                recipientPhone: saved.recipientPhone,
                province: saved.province,
                ward: saved.ward,
                addressLine: saved.addressLine,
            };
        } else {
            const value = params.address.value;
            snapshot = {
                recipientName: value.recipientName,
                recipientPhone: value.recipientPhone,
                province: value.province,
                ward: value.ward ?? null,
                addressLine: value.addressLine,
            };
        }

        const totals = computeTotals(subtotalMinorOf(lines));

        let order: { id: string } | undefined;
        for (let attempt = 0; attempt < ORDER_NUMBER_MAX_ATTEMPTS && !order; attempt += 1) {
            try {
                // Savepoint: vi phạm unique làm hỏng transaction cha nếu không có lớp này.
                order = await tx.transaction(async (inner) => {
                    const [created] = await inner
                        .insert(ordersInCommerce)
                        .values({
                            orderNumber: generateOrderNumber(params.now),
                            userId,
                            recipientName: snapshot.recipientName,
                            recipientPhone: snapshot.recipientPhone,
                            shippingAddress: snapshot,
                            deliveryDate: params.deliveryDate,
                            deliveryNote: params.deliveryNote,
                            subtotal: totals.subtotal,
                            shippingFee: totals.shippingFee,
                            discountAmount: totals.discountAmount,
                            totalAmount: totals.totalAmount,
                            paymentMethod: 'COD',
                            paymentStatus: 'UNPAID',
                            status: 'PENDING',
                        })
                        .returning({ id: ordersInCommerce.id });
                    return created!;
                });
            } catch (error) {
                if (!isUniqueViolation(error, 'orders_order_number_key')) throw error;
            }
        }
        if (!order) return { status: 'ORDER_NUMBER_EXHAUSTED' };

        const items = await tx
            .insert(orderItemsInCommerce)
            .values(
                lines.map((line) => ({
                    orderId: order.id,
                    itemType: 'STANDARD',
                    productId: line.productId,
                    productNameSnapshot: line.name,
                    recipeSnapshot: { sku: line.sku, slug: line.slug },
                    quantity: line.quantity,
                    unitPrice: line.price,
                    lineTotal: fromMinor(toMinor(line.price) * line.quantity),
                })),
            )
            .returning({ id: orderItemsInCommerce.id, productId: orderItemsInCommerce.productId });
        const itemIdByProduct = new Map(items.map((item) => [item.productId, item.id]));

        // `lines` đã sắp theo id sản phẩm, khớp thứ tự khóa ở trên.
        for (const line of lines) {
            await tx
                .update(finishedGoodsInventoryInInventory)
                .set({
                    reservedQty: sql`${finishedGoodsInventoryInInventory.reservedQty} + ${line.quantity}`,
                    updatedAt: now(),
                })
                .where(eq(finishedGoodsInventoryInInventory.productId, line.productId));
        }

        await tx.insert(inventoryReservationsInInventory).values(
            lines.map((line) => ({
                orderId: order.id,
                orderItemId: itemIdByProduct.get(line.productId)!,
                productId: line.productId,
                quantity: String(line.quantity),
                status: 'ACTIVE',
            })),
        );

        await tx.insert(orderStatusHistoriesInCommerce).values({
            orderId: order.id,
            fromStatus: null,
            toStatus: 'PENDING',
            changedBy: userId,
            reason: 'Khách đặt hàng',
        });

        await tx.delete(cartItemsInCommerce).where(eq(cartItemsInCommerce.cartId, cart.id));

        if (params.address.kind === 'new' && params.address.save) {
            // Đủ chỗ thì lưu; chạm giới hạn thì bỏ qua, không làm hỏng đơn đã đặt.
            await insertAddress(tx, userId, params.address.value);
        }

        return { status: 'OK', orderId: order.id };
    });
}

/**
 * Trả lại tồn đã giữ của đơn: giảm `reserved_qty` và chuyển reservation `ACTIVE` sang `RELEASED`.
 * Gọi trong transaction đã khóa dòng đơn; khóa dòng tồn kho theo thứ tự id sản phẩm để tránh deadlock.
 */
export async function releaseActiveReservations(tx: Tx, orderId: string): Promise<void> {
    const reservations = await tx
        .select({
            id: inventoryReservationsInInventory.id,
            productId: inventoryReservationsInInventory.productId,
            quantity: inventoryReservationsInInventory.quantity,
        })
        .from(inventoryReservationsInInventory)
        .where(
            and(
                eq(inventoryReservationsInInventory.orderId, orderId),
                eq(inventoryReservationsInInventory.status, 'ACTIVE'),
            ),
        )
        .orderBy(asc(inventoryReservationsInInventory.productId))
        .for('update');

    for (const reservation of reservations) {
        if (reservation.productId === null) continue;
        await tx
            .update(finishedGoodsInventoryInInventory)
            .set({
                reservedQty: sql`${finishedGoodsInventoryInInventory.reservedQty} - ${Number(reservation.quantity)}`,
                updatedAt: now(),
            })
            .where(eq(finishedGoodsInventoryInInventory.productId, reservation.productId));
    }

    if (reservations.length > 0) {
        await tx
            .update(inventoryReservationsInInventory)
            .set({ status: 'RELEASED', updatedAt: now() })
            .where(
                inArray(
                    inventoryReservationsInInventory.id,
                    reservations.map((reservation) => reservation.id),
                ),
            );
    }
}

export type CancelOrderResult = { status: 'OK' } | { status: 'ORDER_NOT_FOUND' } | { status: 'NOT_CANCELLABLE' };

/** Khách huỷ đơn đang chờ xác nhận: trả lại tồn đã giữ và ghi lịch sử. */
export async function cancelPendingOrder(
    userId: string,
    orderId: string,
    reason: string | null,
): Promise<CancelOrderResult> {
    return db.transaction(async (tx): Promise<CancelOrderResult> => {
        const [order] = await tx
            .select({ id: ordersInCommerce.id, status: ordersInCommerce.status })
            .from(ordersInCommerce)
            .where(and(eq(ordersInCommerce.id, orderId), eq(ordersInCommerce.userId, userId)))
            .for('update')
            .limit(1);
        if (!order) return { status: 'ORDER_NOT_FOUND' };
        if (order.status !== 'PENDING') return { status: 'NOT_CANCELLABLE' };

        await releaseActiveReservations(tx, orderId);

        await tx
            .update(ordersInCommerce)
            .set({ status: 'CANCELLED', updatedAt: now() })
            .where(eq(ordersInCommerce.id, orderId));

        await tx.insert(orderStatusHistoriesInCommerce).values({
            orderId,
            fromStatus: 'PENDING',
            toStatus: 'CANCELLED',
            changedBy: userId,
            reason: reason ?? 'Khách huỷ đơn',
        });

        return { status: 'OK' };
    });
}

export interface OrderRow {
    id: string;
    orderNumber: string;
    recipientName: string;
    recipientPhone: string;
    shippingAddress: unknown;
    deliveryDate: string;
    deliveryNote: string | null;
    subtotal: string;
    shippingFee: string;
    discountAmount: string;
    totalAmount: string;
    paymentMethod: string;
    paymentStatus: string;
    status: string;
    createdAt: string;
}

export interface OrderItemRow {
    orderId: string;
    productId: string | null;
    name: string;
    quantity: number;
    unitPrice: string;
    lineTotal: string;
    imageUrl: string | null;
    imageAlt: string | null;
}

export interface OrderHistoryRow {
    fromStatus: string | null;
    toStatus: string;
    reason: string | null;
    createdAt: string;
}

const orderColumns = {
    id: ordersInCommerce.id,
    orderNumber: ordersInCommerce.orderNumber,
    recipientName: ordersInCommerce.recipientName,
    recipientPhone: ordersInCommerce.recipientPhone,
    shippingAddress: ordersInCommerce.shippingAddress,
    deliveryDate: ordersInCommerce.deliveryDate,
    deliveryNote: ordersInCommerce.deliveryNote,
    subtotal: ordersInCommerce.subtotal,
    shippingFee: ordersInCommerce.shippingFee,
    discountAmount: ordersInCommerce.discountAmount,
    totalAmount: ordersInCommerce.totalAmount,
    paymentMethod: ordersInCommerce.paymentMethod,
    paymentStatus: ordersInCommerce.paymentStatus,
    status: ordersInCommerce.status,
    createdAt: ordersInCommerce.createdAt,
};

export async function findItemsOfOrders(orderIds: string[]): Promise<OrderItemRow[]> {
    if (orderIds.length === 0) return [];

    return db
        .select({
            orderId: orderItemsInCommerce.orderId,
            productId: orderItemsInCommerce.productId,
            name: orderItemsInCommerce.productNameSnapshot,
            quantity: orderItemsInCommerce.quantity,
            unitPrice: orderItemsInCommerce.unitPrice,
            lineTotal: orderItemsInCommerce.lineTotal,
            imageUrl: productImagesInCatalog.secureUrl,
            imageAlt: productImagesInCatalog.altText,
        })
        .from(orderItemsInCommerce)
        .leftJoin(
            productImagesInCatalog,
            and(
                eq(productImagesInCatalog.productId, orderItemsInCommerce.productId),
                eq(productImagesInCatalog.isPrimary, true),
            ),
        )
        .where(inArray(orderItemsInCommerce.orderId, orderIds))
        .orderBy(asc(orderItemsInCommerce.createdAt), asc(orderItemsInCommerce.id));
}

export async function findOrdersPage(
    userId: string,
    page: number,
    limit: number,
): Promise<{ orders: OrderRow[]; items: OrderItemRow[]; total: number }> {
    const [totalRow] = await db
        .select({ total: count() })
        .from(ordersInCommerce)
        .where(eq(ordersInCommerce.userId, userId));

    const orders = await db
        .select(orderColumns)
        .from(ordersInCommerce)
        .where(eq(ordersInCommerce.userId, userId))
        .orderBy(desc(ordersInCommerce.createdAt), asc(ordersInCommerce.id))
        .limit(limit)
        .offset((page - 1) * limit);

    const items = await findItemsOfOrders(orders.map((order) => order.id));

    return { orders, items, total: totalRow?.total ?? 0 };
}

export async function findOrderDetail(
    userId: string,
    orderId: string,
): Promise<{ order: OrderRow; items: OrderItemRow[]; history: OrderHistoryRow[] } | null> {
    const [order] = await db
        .select(orderColumns)
        .from(ordersInCommerce)
        .where(and(eq(ordersInCommerce.id, orderId), eq(ordersInCommerce.userId, userId)))
        .limit(1);
    if (!order) return null;

    const items = await findItemsOfOrders([orderId]);
    const history = await db
        .select({
            fromStatus: orderStatusHistoriesInCommerce.fromStatus,
            toStatus: orderStatusHistoriesInCommerce.toStatus,
            reason: orderStatusHistoriesInCommerce.reason,
            createdAt: orderStatusHistoriesInCommerce.createdAt,
        })
        .from(orderStatusHistoriesInCommerce)
        .where(eq(orderStatusHistoriesInCommerce.orderId, orderId))
        .orderBy(asc(orderStatusHistoriesInCommerce.createdAt), asc(orderStatusHistoriesInCommerce.id));

    return { order, items, history };
}
