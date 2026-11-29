import type { PaginationMeta } from '../../utils/api-response';
import { ApiError } from '../../utils/api-error';
import * as cartRepository from '../cart/cart.repository';
import { buildCartView, type CartView } from '../cart/cart.service';
import * as repository from './orders.repository';
import type { OrderHistoryRow, OrderItemRow, OrderRow } from './orders.repository';
import {
    FREE_SHIPPING_THRESHOLD,
    canCustomerCancel,
    computeTotals,
    deliveryDateRange,
    isDeliveryDateAllowed,
    toMinor,
    type OrderTotals,
} from './orders.rules';
import type { CreateOrderInput, ListOrdersQuery } from './orders.schema';

const LIST_PREVIEW_ITEMS = 3;

export interface OrderItemView {
    productId: string | null;
    name: string;
    quantity: number;
    unitPrice: string;
    lineTotal: string;
    image: { secureUrl: string; altText: string | null } | null;
}

export interface OrderSummaryView {
    id: string;
    orderNumber: string;
    status: string;
    paymentStatus: string;
    paymentMethod: string;
    totalAmount: string;
    deliveryDate: string;
    createdAt: string;
    itemCount: number;
    previewItems: OrderItemView[];
    canCancel: boolean;
}

export interface OrderDetailView {
    id: string;
    orderNumber: string;
    status: string;
    paymentStatus: string;
    paymentMethod: string;
    recipientName: string;
    recipientPhone: string;
    shippingAddress: unknown;
    deliveryDate: string;
    deliveryNote: string | null;
    subtotal: string;
    shippingFee: string;
    discountAmount: string;
    totalAmount: string;
    createdAt: string;
    canCancel: boolean;
    items: OrderItemView[];
    history: Array<{ fromStatus: string | null; toStatus: string; reason: string | null; createdAt: string }>;
}

export interface CheckoutQuoteView extends OrderTotals {
    cart: CartView;
    freeShippingThreshold: string;
    minDeliveryDate: string;
    maxDeliveryDate: string;
}

const toItemView = (row: OrderItemRow): OrderItemView => ({
    productId: row.productId,
    name: row.name,
    quantity: row.quantity,
    unitPrice: row.unitPrice,
    lineTotal: row.lineTotal,
    image: row.imageUrl ? { secureUrl: row.imageUrl, altText: row.imageAlt } : null,
});

export function buildOrderSummary(order: OrderRow, items: OrderItemRow[]): OrderSummaryView {
    return {
        id: order.id,
        orderNumber: order.orderNumber,
        status: order.status,
        paymentStatus: order.paymentStatus,
        paymentMethod: order.paymentMethod,
        totalAmount: order.totalAmount,
        deliveryDate: order.deliveryDate,
        createdAt: order.createdAt,
        itemCount: items.reduce((sum, item) => sum + item.quantity, 0),
        previewItems: items.slice(0, LIST_PREVIEW_ITEMS).map(toItemView),
        canCancel: canCustomerCancel(order.status),
    };
}

export function buildOrderDetail(order: OrderRow, items: OrderItemRow[], history: OrderHistoryRow[]): OrderDetailView {
    return {
        id: order.id,
        orderNumber: order.orderNumber,
        status: order.status,
        paymentStatus: order.paymentStatus,
        paymentMethod: order.paymentMethod,
        recipientName: order.recipientName,
        recipientPhone: order.recipientPhone,
        shippingAddress: order.shippingAddress,
        deliveryDate: order.deliveryDate,
        deliveryNote: order.deliveryNote,
        subtotal: order.subtotal,
        shippingFee: order.shippingFee,
        discountAmount: order.discountAmount,
        totalAmount: order.totalAmount,
        createdAt: order.createdAt,
        canCancel: canCustomerCancel(order.status),
        items: items.map(toItemView),
        history: history.map((entry) => ({ ...entry })),
    };
}

const orderNotFound = (): ApiError => new ApiError(404, 'ORDER_NOT_FOUND', 'Không tìm thấy đơn hàng');

/** Báo giá cho checkout: tạm tính, phí ship, tổng và khoảng ngày giao do server quyết định. */
export async function getCheckoutQuote(userId: string, now: Date = new Date()): Promise<CheckoutQuoteView> {
    const cart = buildCartView(await cartRepository.findCartLines(userId));
    const range = deliveryDateRange(now);

    return {
        cart,
        ...computeTotals(toMinor(cart.subtotal)),
        freeShippingThreshold: `${FREE_SHIPPING_THRESHOLD}.00`,
        minDeliveryDate: range.min,
        maxDeliveryDate: range.max,
    };
}

export async function getOrder(userId: string, orderId: string): Promise<OrderDetailView> {
    const detail = await repository.findOrderDetail(userId, orderId);
    if (!detail) throw orderNotFound();
    return buildOrderDetail(detail.order, detail.items, detail.history);
}

export async function listOrders(
    userId: string,
    query: ListOrdersQuery,
): Promise<{ orders: OrderSummaryView[]; meta: PaginationMeta }> {
    const { orders, items, total } = await repository.findOrdersPage(userId, query.page, query.limit);

    const itemsByOrder = new Map<string, OrderItemRow[]>();
    for (const item of items) {
        const bucket = itemsByOrder.get(item.orderId);
        if (bucket) bucket.push(item);
        else itemsByOrder.set(item.orderId, [item]);
    }

    const totalPages = total === 0 ? 0 : Math.ceil(total / query.limit);

    return {
        orders: orders.map((order) => buildOrderSummary(order, itemsByOrder.get(order.id) ?? [])),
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

export async function createOrder(
    userId: string,
    input: CreateOrderInput,
    now: Date = new Date(),
): Promise<OrderDetailView> {
    if (!isDeliveryDateAllowed(input.deliveryDate, now)) {
        const range = deliveryDateRange(now);
        throw new ApiError(
            422,
            'INVALID_DELIVERY_DATE',
            'Ngày giao phải từ ngày mai và không quá 30 ngày kể từ hôm nay',
            { minDeliveryDate: range.min, maxDeliveryDate: range.max },
        );
    }

    const address: repository.AddressSource =
        input.addressId !== undefined
            ? { kind: 'saved', addressId: input.addressId }
            : { kind: 'new', value: input.address!, save: input.saveAddress };

    const result = await repository.createOrder({
        userId,
        address,
        deliveryDate: input.deliveryDate,
        deliveryNote: input.deliveryNote ?? null,
        now,
    });

    switch (result.status) {
        case 'OK':
            return getOrder(userId, result.orderId);
        case 'CART_EMPTY':
            throw new ApiError(422, 'CART_EMPTY', 'Giỏ hàng đang trống');
        case 'ADDRESS_NOT_FOUND':
            throw new ApiError(404, 'ADDRESS_NOT_FOUND', 'Không tìm thấy địa chỉ');
        case 'STOCK_ISSUES':
            throw new ApiError(409, 'INSUFFICIENT_STOCK', 'Một số sản phẩm trong giỏ không đủ hàng để đặt', {
                items: result.issues,
            });
        case 'ORDER_NUMBER_EXHAUSTED':
            throw new ApiError(503, 'ORDER_NUMBER_UNAVAILABLE', 'Không thể tạo mã đơn hàng, vui lòng thử lại');
    }
}

export async function cancelOrder(userId: string, orderId: string, reason: string | null): Promise<OrderDetailView> {
    const result = await repository.cancelPendingOrder(userId, orderId, reason);

    switch (result.status) {
        case 'OK':
            return getOrder(userId, orderId);
        case 'ORDER_NOT_FOUND':
            throw orderNotFound();
        case 'NOT_CANCELLABLE':
            throw new ApiError(422, 'ORDER_NOT_CANCELLABLE', 'Chỉ có thể huỷ đơn hàng khi đang chờ xác nhận');
    }
}
