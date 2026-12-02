import { z } from 'zod';
import { addressFieldsSchema } from '../addresses/addresses.schema';
import { isoDateSchema } from '../orders/orders.schema';
import { ORDER_STATUSES, PAYMENT_STATUSES } from './admin-orders.rules';

export const ADMIN_ORDERS_PAGE_SIZE = 20;

export const adminOrderListQuerySchema = z
    .object({
        page: z.coerce.number().int().positive().default(1),
        limit: z.coerce.number().int().positive().max(100).default(ADMIN_ORDERS_PAGE_SIZE),
        status: z.enum(ORDER_STATUSES).optional(),
        paymentStatus: z.enum(PAYMENT_STATUSES).optional(),
        deliveryFrom: isoDateSchema.optional(),
        deliveryTo: isoDateSchema.optional(),
        search: z.string().trim().min(1).max(100).optional(),
    })
    .strict()
    .refine((value) => !value.deliveryFrom || !value.deliveryTo || value.deliveryFrom <= value.deliveryTo, {
        message: 'Ngày giao bắt đầu không được sau ngày giao kết thúc',
        path: ['deliveryFrom'],
    });

export const adminOrderParamsSchema = z.object({ orderId: z.string().uuid() });

/** `PENDING` không phải đích hợp lệ vì không có bước nào đi lùi về đó. */
export const updateOrderStatusSchema = z
    .object({
        status: z.enum(['CONFIRMED', 'PROCESSING', 'SHIPPING', 'COMPLETED', 'CANCELLED']),
        reason: z.string().trim().min(1).max(500).optional(),
    })
    .strict()
    .refine((value) => value.status !== 'CANCELLED' || value.reason !== undefined, {
        message: 'Cần nhập lý do khi huỷ đơn',
        path: ['reason'],
    });

/**
 * Sửa địa chỉ và/hoặc ngày giao của đơn chưa giao. Phải đổi ít nhất một thứ và bắt buộc có lý do.
 * Địa chỉ thay cả bản chụp (không có `label` vì đơn không dùng nhãn sổ địa chỉ).
 */
export const updateOrderDeliverySchema = z
    .object({
        address: addressFieldsSchema.omit({ label: true }).strict().optional(),
        deliveryDate: isoDateSchema.optional(),
        reason: z.string().trim().min(3, 'Vui lòng nhập lý do (ít nhất 3 ký tự)').max(500),
    })
    .strict()
    .refine((value) => value.address !== undefined || value.deliveryDate !== undefined, {
        message: 'Cần đổi địa chỉ hoặc ngày giao',
        path: ['address'],
    });

/** Admin xác nhận đã hoàn tiền thủ công; lý do (mã giao dịch hoàn, ghi chú) là tuỳ chọn. */
export const refundOrderSchema = z.object({ reason: z.string().trim().min(1).max(500).optional() }).strict();

export type RefundOrderInput = z.infer<typeof refundOrderSchema>;
export type AdminOrderListQuery = z.infer<typeof adminOrderListQuerySchema>;
export type UpdateOrderStatusInput = z.infer<typeof updateOrderStatusSchema>;
export type UpdateOrderDeliveryInput = z.infer<typeof updateOrderDeliverySchema>;
