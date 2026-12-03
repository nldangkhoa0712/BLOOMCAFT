import { ApiError } from '../../utils/api-error';
import type { PaginationMeta } from '../../utils/api-response';
import type { OrderItemRow } from '../orders/orders.repository';
import { readRecipeIngredients, type OrderItemIngredientView } from '../orders/orders.service';
import * as repository from './admin-orders.repository';
import type { AdminOrderDetailRow, AdminOrderHistoryRow, AdminOrderRow } from './admin-orders.repository';
import { deliveryDateRange } from '../orders/orders.rules';
import { needsRefund } from '../payments/payments.rules';
import { confirmRefund } from '../payments/payments.service';
import { allowedTransitions, canAdminEditDelivery, type AllowedTransitions } from './admin-orders.rules';
import type {
    AdminOrderListQuery,
    RefundOrderInput,
    UpdateOrderDeliveryInput,
    UpdateOrderStatusInput,
} from './admin-orders.schema';

export interface AdminOrderSummaryView {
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
    itemCount: number;
    /** Đơn đã huỷ nhưng khách đã trả: cần hoàn tiền thủ công. */
    needsRefund: boolean;
}

export interface AdminOrderDetailView extends Omit<AdminOrderSummaryView, 'itemCount' | 'customerEmail'> {
    customer: { id: string; fullName: string; email: string };
    shippingAddress: unknown;
    deliveryNote: string | null;
    subtotal: string;
    shippingFee: string;
    discountAmount: string;
    items: Array<{
        productId: string | null;
        itemType: string;
        /** Nguyên liệu cần chuẩn bị cho bó hoa thiết kế bằng AI (dòng `CUSTOM`). */
        ingredients: OrderItemIngredientView[] | null;
        name: string;
        quantity: number;
        unitPrice: string;
        lineTotal: string;
        image: { secureUrl: string; altText: string | null } | null;
    }>;
    history: Array<{
        fromStatus: string | null;
        toStatus: string;
        reason: string | null;
        createdAt: string;
        changedBy: { id: string; fullName: string } | null;
    }>;
    transitions: AllowedTransitions;
    /** Được sửa địa chỉ hoặc ngày giao (đơn chưa giao). */
    canEditDelivery: boolean;
    /** Khoảng ngày giao hợp lệ khi đổi ngày, do server quyết định (giờ Việt Nam). */
    deliveryDateRange: { min: string; max: string };
}

export function buildAdminOrderSummary(row: AdminOrderRow, itemCount: number): AdminOrderSummaryView {
    return { ...row, itemCount, needsRefund: needsRefund(row) };
}

export function buildAdminOrderDetail(
    order: AdminOrderDetailRow,
    items: OrderItemRow[],
    history: AdminOrderHistoryRow[],
    now: Date = new Date(),
): AdminOrderDetailView {
    return {
        id: order.id,
        orderNumber: order.orderNumber,
        status: order.status,
        paymentStatus: order.paymentStatus,
        paymentMethod: order.paymentMethod,
        needsRefund: needsRefund(order),
        totalAmount: order.totalAmount,
        deliveryDate: order.deliveryDate,
        createdAt: order.createdAt,
        recipientName: order.recipientName,
        recipientPhone: order.recipientPhone,
        customer: { id: order.customerId, fullName: order.customerName, email: order.customerEmail },
        shippingAddress: order.shippingAddress,
        deliveryNote: order.deliveryNote,
        subtotal: order.subtotal,
        shippingFee: order.shippingFee,
        discountAmount: order.discountAmount,
        items: items.map((item) => ({
            productId: item.productId,
            itemType: item.itemType,
            ingredients: item.itemType === 'CUSTOM' ? readRecipeIngredients(item.recipeSnapshot) : null,
            name: item.name,
            quantity: item.quantity,
            unitPrice: item.unitPrice,
            lineTotal: item.lineTotal,
            image: item.imageUrl ? { secureUrl: item.imageUrl, altText: item.imageAlt } : null,
        })),
        history: history.map((entry) => ({
            fromStatus: entry.fromStatus,
            toStatus: entry.toStatus,
            reason: entry.reason,
            createdAt: entry.createdAt,
            changedBy:
                entry.changedById !== null && entry.changedByName !== null
                    ? { id: entry.changedById, fullName: entry.changedByName }
                    : null,
        })),
        transitions: allowedTransitions(order.status),
        canEditDelivery: canAdminEditDelivery(order.status),
        deliveryDateRange: deliveryDateRange(now),
    };
}

const orderNotFound = (): ApiError => new ApiError(404, 'ORDER_NOT_FOUND', 'Không tìm thấy đơn hàng');

export async function listAdminOrders(
    query: AdminOrderListQuery,
): Promise<{ orders: AdminOrderSummaryView[]; meta: PaginationMeta }> {
    const { rows, itemCounts, total } = await repository.findAdminOrders(query);
    const totalPages = total === 0 ? 0 : Math.ceil(total / query.limit);

    return {
        orders: rows.map((row) => buildAdminOrderSummary(row, itemCounts.get(row.id) ?? 0)),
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

export async function getAdminOrder(orderId: string): Promise<AdminOrderDetailView> {
    const detail = await repository.findAdminOrderDetail(orderId);
    if (!detail) throw orderNotFound();
    return buildAdminOrderDetail(detail.order, detail.items, detail.history);
}

export async function updateOrderDelivery(
    adminId: string,
    orderId: string,
    input: UpdateOrderDeliveryInput,
    now: Date = new Date(),
): Promise<AdminOrderDetailView> {
    const address = input.address && { ...input.address, ward: input.address.ward ?? null };
    const result = await repository.changeOrderDelivery(
        adminId,
        orderId,
        { address, deliveryDate: input.deliveryDate, reason: input.reason },
        now,
    );

    switch (result.status) {
        case 'OK':
            return getAdminOrder(orderId);
        case 'ORDER_NOT_FOUND':
            throw orderNotFound();
        case 'NOT_EDITABLE':
            throw new ApiError(
                422,
                'ORDER_DELIVERY_NOT_EDITABLE',
                'Chỉ sửa được địa chỉ hoặc ngày giao khi đơn chưa chuyển sang đang giao',
                { currentStatus: result.currentStatus },
            );
        case 'INVALID_DELIVERY_DATE':
            throw new ApiError(
                422,
                'INVALID_DELIVERY_DATE',
                'Ngày giao phải từ ngày mai và không quá 30 ngày kể từ hôm nay',
                { minDeliveryDate: result.minDeliveryDate, maxDeliveryDate: result.maxDeliveryDate },
            );
        case 'NO_CHANGES':
            throw new ApiError(422, 'NO_DELIVERY_CHANGES', 'Địa chỉ và ngày giao không có thay đổi nào');
    }
}

export async function updateOrderStatus(
    adminId: string,
    orderId: string,
    input: UpdateOrderStatusInput,
): Promise<AdminOrderDetailView> {
    const result = await repository.changeOrderStatus(adminId, orderId, input.status, input.reason ?? null);

    switch (result.status) {
        case 'OK':
            return getAdminOrder(orderId);
        case 'ORDER_NOT_FOUND':
            throw orderNotFound();
        case 'INVALID_TRANSITION':
            throw new ApiError(422, 'INVALID_STATUS_TRANSITION', 'Không thể chuyển đơn hàng sang trạng thái này', {
                currentStatus: result.currentStatus,
                ...allowedTransitions(result.currentStatus),
            });
        case 'PAYMENT_REQUIRED':
            throw new ApiError(
                422,
                'PAYMENT_REQUIRED',
                'Đơn thanh toán VNPay chưa được thanh toán nên chưa thể xác nhận. Hãy chờ khách thanh toán hoặc huỷ đơn.',
            );
        case 'RESERVATION_MISSING':
            throw new ApiError(
                409,
                'RESERVATION_MISSING',
                'Nguyên liệu hoặc sản phẩm của đơn không còn được giữ chỗ đầy đủ nên chưa thể tiếp tục. Hãy kiểm tra tồn kho hoặc huỷ đơn.',
                { shortfalls: result.shortfalls },
            );
        case 'JOURNEYS_NOT_READY':
            throw new ApiError(
                409,
                'JOURNEYS_NOT_READY',
                `Còn ${result.pending} bó hoa chưa sẵn sàng giao. Hãy hoàn tất hành trình hoa trước khi chuyển sang đang giao.`,
                { pending: result.pending },
            );
        case 'INVENTORY_MISMATCH':
            throw new ApiError(
                409,
                'INVENTORY_MISMATCH',
                'Tồn kho không khớp với đơn hàng nên chưa thể xuất kho. Vui lòng kiểm tra tồn kho sản phẩm.',
                { productId: result.productId, ingredientId: result.ingredientId },
            );
    }
}

/** Admin xác nhận đã hoàn tiền thủ công cho đơn đã huỷ mà khách đã trả. */
export async function refundOrder(adminId: string, orderId: string, input: RefundOrderInput): Promise<AdminOrderDetailView> {
    await confirmRefund(adminId, orderId, input.reason ?? null);
    return getAdminOrder(orderId);
}