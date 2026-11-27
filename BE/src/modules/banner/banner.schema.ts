import { z } from 'zod';

export const MAX_ACTIVE_BANNERS = 5;

const uuidSchema = z.string().uuid();

const titleSchema = z.string().trim().min(1, 'Tiêu đề không được để trống').max(150);

const subtitleSchema = z
    .string()
    .trim()
    .max(300)
    .transform((value) => (value === '' ? null : value))
    .nullable();

export const idParamsSchema = z.object({ id: uuidSchema });

/** Body multipart: mọi field đều là chuỗi nên `isActive` nhận 'true' | 'false'. */
export const createBannerBodySchema = z
    .object({
        title: titleSchema,
        subtitle: subtitleSchema.optional(),
        isActive: z
            .enum(['true', 'false'])
            .optional()
            .transform((value) => value !== 'false'),
    })
    .strict();

export const updateBannerSchema = z
    .object({
        title: titleSchema.optional(),
        subtitle: subtitleSchema.optional(),
        isActive: z.boolean().optional(),
    })
    .strict()
    .refine((value) => Object.keys(value).length > 0, { message: 'Cần ít nhất một trường để cập nhật' });

export const reorderBannersSchema = z
    .object({
        bannerIds: z
            .array(uuidSchema)
            .min(1)
            .max(50)
            .refine((ids) => new Set(ids).size === ids.length, { message: 'Danh sách banner bị trùng' }),
    })
    .strict();

export type CreateBannerInput = z.infer<typeof createBannerBodySchema>;
export type UpdateBannerInput = z.infer<typeof updateBannerSchema>;
