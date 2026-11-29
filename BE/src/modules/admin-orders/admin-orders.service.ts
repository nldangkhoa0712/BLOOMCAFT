import { ApiError } from '../../utils/api-error';
import type { PaginationMeta } from '../../utils/api-response';
import type { OrderItemRow } from '../orders/orders.repository';
import { readRecipeIngredients, type OrderItemIngredientView } from '../orders/orders.service';
import * as repository from './admin-orders.repository';
import type { AdminOrderDetailRow, AdminOrderHistoryRow, AdminOrderRow } from './admin-orders.repository';
import { allowedTransitions, type AllowedTransitions } from './admin-orders.rules';
import type { AdminOrderListQuery, UpdateOrderStatusInput } from './admin-orders.schema';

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
}

export function buildAdminOrderSummary(row: AdminOrderRow, itemCount: number): AdminOrderSummaryView {
    return { ...row, itemCount };
}

export function buildAdminOrderDetail(
    order: AdminOrderDetailRow,
    items: OrderItemRow[],
    history: AdminOrderHistoryRow[],
): AdminOrderDetailView {
    return {
        id: order.id,
        orderNumber: order.orderNumber,
        status: order.status,
        paymentStatus: order.paymentStatus,
        paymentMethod: order.paymentMethod,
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
