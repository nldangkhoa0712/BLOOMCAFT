import type { PaginationMeta } from '../../utils/api-response';
import { ApiError } from '../../utils/api-error';
import * as cartRepository from '../cart/cart.repository';
import { canPayOnline, isPaymentOverdue, needsRefund, paymentDeadline } from '../payments/payments.rules';
import { createPaymentLink, expireIfOverdue, requireVnpayConfig, type PaymentLinkView } from '../payments/payments.service';
import { findCustomerJourneys, type CustomerJourneyRow } from '../fulfillment/fulfillment.repository';
import { buildCartView, type CartView } from '../cart/cart.service';
import * as designOrderRepository from './orders.design.repository';
import type { IngredientIssue } from './orders.design.rules';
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
import type { CreateDesignOrderInput, CreateOrderInput, DesignQuoteQuery, ListOrdersQuery } from './orders.schema';

const LIST_PREVIEW_ITEMS = 3;

export interface OrderItemIngredientView {
    name: string;
    quantity: string;
    unit: string;
}

export interface OrderItemView {
    productId: string | null;
    itemType: string;
    /** Thiết kế AI gốc của dòng `CUSTOM`. */
    designId: string | null;
    /** Công thức đã chụp lúc đặt, để khách và admin biết bó hoa gồm gì (chỉ dòng `CUSTOM`). */
    ingredients: OrderItemIngredientView[] | null;
    /** Lời giải thích AI, giá vật liệu/công/bán từ bản chụp (chỉ dòng `CUSTOM`). */
    design: OrderItemDesignView | null;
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
    /** Đơn đã huỷ nhưng khách đã trả tiền: chờ admin hoàn tiền. */
    needsRefund: boolean;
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
    needsRefund: boolean;
    /** Còn trả tiền (hoặc trả lại) được qua VNPay. */
    canPay: boolean;
    /** Hạn thanh toán; chỉ có khi canPay. */
    paymentExpiresAt: string | null;
    items: OrderItemView[];
    history: Array<{ fromStatus: string | null; toStatus: string; reason: string | null; createdAt: string }>;
    /** Hành trình làm hoa của từng bó (chỉ có sau khi đơn được xác nhận). */
    journeys: CustomerJourneyRow[];
}

export interface CheckoutQuoteView extends OrderTotals {
    cart: CartView;
    freeShippingThreshold: string;
    minDeliveryDate: string;
    maxDeliveryDate: string;
}

/** Đọc danh sách nguyên liệu từ bản chụp công thức; dữ liệu không đúng cấu trúc thì coi như không có. */
export function readRecipeIngredients(snapshot: unknown): OrderItemIngredientView[] | null {
    if (typeof snapshot !== 'object' || snapshot === null || !('items' in snapshot) || !Array.isArray(snapshot.items)) {
        return null;
    }
    const ingredients = snapshot.items.flatMap((item: unknown): OrderItemIngredientView[] => {
        if (typeof item !== 'object' || item === null) return [];
        const { name, quantity, unit } = item as Record<string, unknown>;
        return typeof name === 'string' && typeof quantity === 'string' && typeof unit === 'string'
            ? [{ name, quantity, unit }]
            : [];
    });
    return ingredients.length > 0 ? ingredients : null;
}

/** Thông tin thiết kế AI hiển thị ở chi tiết đơn. Giá lấy từ bản chụp lúc đặt, không tính lại theo giá hiện tại. */
export interface OrderItemDesignView {
    explanation: string | null;
    materialCost: string | null;
    laborCost: string | null;
    sellingPrice: string | null;
}

const textOrNull = (value: unknown): string | null => (typeof value === 'string' && value !== '' ? value : null);

/** Đơn cũ chưa chụp lời giải thích thì dùng lời giải thích hiện có của phương án. */
export function readDesignInfo(snapshot: unknown, fallbackExplanation: string | null): OrderItemDesignView {
    const record = typeof snapshot === 'object' && snapshot !== null ? (snapshot as Record<string, unknown>) : {};
    return {
        explanation: textOrNull(record.explanation) ?? textOrNull(fallbackExplanation),
        materialCost: textOrNull(record.materialCost),
        laborCost: textOrNull(record.laborCost),
        sellingPrice: textOrNull(record.sellingPrice),
    };
}

const toItemView = (row: OrderItemRow): OrderItemView => {
    const isCustom = row.itemType === 'CUSTOM';
    return {
        productId: row.productId,
        itemType: row.itemType,
        designId: row.designId,
        ingredients: isCustom ? readRecipeIngredients(row.recipeSnapshot) : null,
        design: isCustom ? readDesignInfo(row.recipeSnapshot, row.designExplanation) : null,
        name: row.name,
        quantity: row.quantity,
        unitPrice: row.unitPrice,
        lineTotal: row.lineTotal,
        image: row.imageUrl
            ? { secureUrl: row.imageUrl, altText: row.imageAlt }
            : isCustom && row.designPreviewUrl
              ? { secureUrl: row.designPreviewUrl, altText: 'Bản xem trước thiết kế AI' }
              : null,
    };
};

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
        needsRefund: needsRefund(order),
    };
}

export function buildOrderDetail(
    order: OrderRow,
    items: OrderItemRow[],
    history: OrderHistoryRow[],
    journeys: CustomerJourneyRow[] = [],
    now: Date = new Date(),
): OrderDetailView {
    const paymentState = { ...order, createdAtMs: Date.parse(order.createdAt) };
    const canPay = canPayOnline(paymentState, now.getTime());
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
        needsRefund: needsRefund(order),
        canPay,
        paymentExpiresAt: canPay ? paymentDeadline(paymentState.createdAtMs).toISOString() : null,
        items: items.map(toItemView),
        // Dòng có trạng thái đầu bằng trạng thái cuối là ghi chú nội bộ của admin (sửa thông tin giao), không hiện cho khách.
        history: history.filter((entry) => entry.fromStatus !== entry.toStatus).map((entry) => ({ ...entry })),
        journeys,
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

export async function getOrder(userId: string, orderId: string, now: Date = new Date()): Promise<OrderDetailView> {
    let detail = await repository.findOrderDetail(userId, orderId);
    if (!detail) throw orderNotFound();
    // Đơn VNPay quá hạn: xử lý ngay (hỏi VNPay rồi huỷ hoặc ghi đã trả) thay vì chờ lượt quét định kỳ.
    if (isPaymentOverdue({ ...detail.order, createdAtMs: Date.parse(detail.order.createdAt) }, now.getTime())) {
        await expireIfOverdue(orderId, now);
        detail = (await repository.findOrderDetail(userId, orderId)) ?? detail;
    }
    const journeys = await findCustomerJourneys(orderId);
    return buildOrderDetail(detail.order, detail.items, detail.history, journeys, now);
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

/** Đơn vừa tạo; đơn VNPay kèm đường dẫn thanh toán (`null` nếu COD hoặc chưa tạo được link, khách thanh toán lại từ chi tiết đơn). */
export interface CreatedOrderView extends OrderDetailView {
    payment: PaymentLinkView | null;
}

async function withPaymentLink(
    userId: string,
    orderId: string,
    view: OrderDetailView,
    method: repository.PaymentMethod,
    ipAddress: string | undefined,
    now: Date,
): Promise<CreatedOrderView> {
    if (method !== 'VNPAY') return { ...view, payment: null };
    try {
        return { ...view, payment: await createPaymentLink(userId, orderId, ipAddress, now) };
    } catch {
        return { ...view, payment: null };
    }
}

export async function createOrder(
    userId: string,
    input: CreateOrderInput,
    now: Date = new Date(),
    ipAddress?: string,
): Promise<CreatedOrderView> {
    if (input.paymentMethod === 'VNPAY') requireVnpayConfig();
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
        paymentMethod: input.paymentMethod,
        now,
    });

    switch (result.status) {
        case 'OK':
            return withPaymentLink(userId, result.orderId, await getOrder(userId, result.orderId), input.paymentMethod, ipAddress, now);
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

export interface DesignQuoteView extends OrderTotals {
    designId: string;
    versionId: string;
    name: string;
    price: string;
    ingredients: OrderItemIngredientView[];
    /** Nguyên liệu không đủ để làm bó hoa ngay lúc này; có phần tử thì không đặt được. */
    issues: IngredientIssue[];
    hasIssues: boolean;
    freeShippingThreshold: string;
    minDeliveryDate: string;
    maxDeliveryDate: string;
}

const designNotFound = (): ApiError => new ApiError(404, 'DESIGN_NOT_FOUND', 'Không tìm thấy thiết kế');

function throwDesignOrderLookupError(status: string): never {
    if (status === 'VERSION_NOT_FOUND') throw new ApiError(404, 'VERSION_NOT_FOUND', 'Không tìm thấy phiên bản thiết kế');
    if (status === 'NOT_SELECTED') {
        throw new ApiError(409, 'VERSION_NOT_SELECTED', 'Hãy chọn phương án thiết kế trước khi đặt mua');
    }
    throw designNotFound();
}

/** Báo giá đặt mua bó hoa thiết kế: giá là giá khách đã thấy khi chọn phương án, phí ship tính như đơn thường. */
export async function getDesignQuote(
    userId: string,
    query: DesignQuoteQuery,
    now: Date = new Date(),
): Promise<DesignQuoteView> {
    const result = await designOrderRepository.findDesignQuote(userId, query.designId, query.versionId);
    if (result.status !== 'OK') throwDesignOrderLookupError(result.status);

    const { data, issues } = result;
    const range = deliveryDateRange(now);

    return {
        designId: data.designId,
        versionId: data.versionId,
        name: data.recipeName ?? 'Bó hoa thiết kế bằng AI',
        price: data.price,
        ingredients: data.lines.map((line) => ({ name: line.name, quantity: line.quantity, unit: line.unit })),
        issues,
        hasIssues: issues.length > 0 || data.existingOrder !== null,
        ...computeTotals(toMinor(data.price)),
        freeShippingThreshold: `${FREE_SHIPPING_THRESHOLD}.00`,
        minDeliveryDate: range.min,
        maxDeliveryDate: range.max,
    };
}

export async function createDesignOrder(
    userId: string,
    input: CreateDesignOrderInput,
    now: Date = new Date(),
    ipAddress?: string,
): Promise<CreatedOrderView> {
    if (input.paymentMethod === 'VNPAY') requireVnpayConfig();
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

    const result = await designOrderRepository.createDesignOrder({
        userId,
        designId: input.designId,
        versionId: input.versionId,
        address,
        deliveryDate: input.deliveryDate,
        deliveryNote: input.deliveryNote ?? null,
        paymentMethod: input.paymentMethod,
        now,
    });

    switch (result.status) {
        case 'OK':
            return withPaymentLink(userId, result.orderId, await getOrder(userId, result.orderId), input.paymentMethod, ipAddress, now);
        case 'ADDRESS_NOT_FOUND':
            throw new ApiError(404, 'ADDRESS_NOT_FOUND', 'Không tìm thấy địa chỉ');
        case 'ALREADY_ORDERED':
            throw new ApiError(409, 'DESIGN_ALREADY_ORDERED', 'Bạn đã đặt mua phương án này rồi', {
                orderId: result.orderId,
                orderNumber: result.orderNumber,
            });
        case 'INGREDIENT_ISSUES':
            throw new ApiError(
                409,
                'INSUFFICIENT_INGREDIENTS',
                'Một số nguyên liệu của bó hoa này không còn đủ để làm. Hãy tạo lại thiết kế để có phương án mới',
                { issues: result.issues },
            );
        case 'ORDER_NUMBER_EXHAUSTED':
            throw new ApiError(503, 'ORDER_NUMBER_UNAVAILABLE', 'Không thể tạo mã đơn hàng, vui lòng thử lại');
        default:
            throwDesignOrderLookupError(result.status);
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
