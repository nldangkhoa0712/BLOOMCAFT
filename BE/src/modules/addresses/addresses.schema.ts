import { z } from 'zod';
import { phoneSchema } from '../../utils/phone';

/** Số địa chỉ tối đa mỗi người dùng được lưu. */
export const MAX_ADDRESSES_PER_USER = 10;

/** Các trường địa chỉ dùng chung cho sổ địa chỉ và địa chỉ nhập mới ở checkout. */
export const addressFieldsSchema = z.object({
    recipientName: z.string().trim().min(1, 'Vui lòng nhập tên người nhận').max(150),
    recipientPhone: phoneSchema,
    province: z.string().trim().min(1, 'Vui lòng nhập tỉnh/thành phố').max(150),
    ward: z.string().trim().min(1).max(150).nullable().optional(),
    addressLine: z.string().trim().min(1, 'Vui lòng nhập địa chỉ cụ thể').max(500),
    label: z.string().trim().min(1).max(50).nullable().optional(),
});

export const createAddressSchema = addressFieldsSchema
    .extend({ isDefault: z.boolean().default(false) })
    .strict();

/** Đổi mặc định chỉ bằng `isDefault: true`; bỏ mặc định bằng cách đặt địa chỉ khác làm mặc định. */
export const updateAddressSchema = addressFieldsSchema
    .partial()
    .extend({ isDefault: z.literal(true).optional() })
    .strict()
    .refine((value) => Object.keys(value).length > 0, { message: 'Cần ít nhất một trường để cập nhật' });

export const addressParamsSchema = z.object({ addressId: z.string().uuid() });

export type AddressFields = z.infer<typeof addressFieldsSchema>;
export type CreateAddressInput = z.infer<typeof createAddressSchema>;
export type UpdateAddressInput = z.infer<typeof updateAddressSchema>;
