import { z } from 'zod';
import { addressFieldsSchema } from '../addresses/addresses.schema';

export const isoDateSchema = z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Ngày giao phải có dạng YYYY-MM-DD')
    .refine((value) => !Number.isNaN(Date.parse(`${value}T00:00:00Z`)) && new Date(`${value}T00:00:00Z`).toISOString().startsWith(value), {
        message: 'Ngày giao không hợp lệ',
    });

/** Chọn địa chỉ đã lưu (`addressId`) hoặc nhập địa chỉ mới (`address`), không được đồng thời cả hai. */
export const createOrderSchema = z
    .object({
        addressId: z.string().uuid().optional(),
        address: addressFieldsSchema.strict().optional(),
        saveAddress: z.boolean().default(false),
        deliveryDate: isoDateSchema,
        deliveryNote: z.string().trim().max(500).optional(),
        paymentMethod: z.enum(['COD', 'VNPAY']).default('COD'),
    })
    .strict()
    .refine((value) => (value.addressId === undefined) !== (value.address === undefined), {
        message: 'Chọn một địa chỉ đã lưu hoặc nhập địa chỉ mới',
        path: ['address'],
    });

/** Đặt mua một phiên bản thiết kế AI đã chọn. Địa chỉ, ngày giao và ghi chú giống đặt hàng thường. */
export const createDesignOrderSchema = z
    .object({
        designId: z.string().uuid(),
        versionId: z.string().uuid(),
        addressId: z.string().uuid().optional(),
        address: addressFieldsSchema.strict().optional(),
        saveAddress: z.boolean().default(false),
        deliveryDate: isoDateSchema,
        deliveryNote: z.string().trim().max(500).optional(),
        paymentMethod: z.enum(['COD', 'VNPAY']).default('COD'),
    })
    .strict()
    .refine((value) => (value.addressId === undefined) !== (value.address === undefined), {
        message: 'Chọn một địa chỉ đã lưu hoặc nhập địa chỉ mới',
        path: ['address'],
    });

export const designQuoteQuerySchema = z
    .object({ designId: z.string().uuid(), versionId: z.string().uuid() })
    .strict();

export const orderParamsSchema = z.object({ orderId: z.string().uuid() });

export const listOrdersQuerySchema = z.object({
    page: z.coerce.number().int().positive().default(1),
    limit: z.coerce.number().int().positive().max(50).default(10),
});

export const cancelOrderSchema = z
    .object({ reason: z.string().trim().min(1).max(500).optional() })
    .strict();

export type CreateOrderInput = z.infer<typeof createOrderSchema>;
export type CreateDesignOrderInput = z.infer<typeof createDesignOrderSchema>;
export type DesignQuoteQuery = z.infer<typeof designQuoteQuerySchema>;
export type ListOrdersQuery = z.infer<typeof listOrdersQuerySchema>;
export type CancelOrderInput = z.infer<typeof cancelOrderSchema>;
