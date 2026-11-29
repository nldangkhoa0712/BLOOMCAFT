import { z } from 'zod';
import { hasAtMostDecimals } from '../admin-ingredients/admin-ingredients.rules';

export const DESIGNS_PAGE_SIZE = 10;

const uuidSchema = z.string().uuid();
const optionalText = (max: number) =>
    z
        .string()
        .trim()
        .max(max)
        .optional()
        .transform((value) => (value ? value : undefined));

export const designParamsSchema = z.object({ designId: uuidSchema });
export const versionParamsSchema = z.object({ designId: uuidSchema, versionId: uuidSchema });

export const createDesignSchema = z
    .object({
        prompt: z.string().trim().min(10, 'Hãy mô tả bó hoa bạn muốn (ít nhất 10 ký tự)').max(1000, 'Tối đa 1000 ký tự'),
        occasion: optionalText(100),
        recipientType: optionalText(100),
        /** Ngân sách tối đa (VND). Phương án có giá dự kiến lớn hơn sẽ bị loại. */
        budget: z
            .number()
            .positive('Ngân sách phải lớn hơn 0')
            .max(100_000_000, 'Ngân sách quá lớn')
            .refine((value) => hasAtMostDecimals(value, 2), { message: 'Ngân sách tối đa 2 chữ số thập phân' })
            .optional(),
        colors: z.array(z.string().trim().min(1).max(50)).max(6, 'Tối đa 6 màu').default([]),
        style: optionalText(100),
    })
    .strict();

export const listDesignsQuerySchema = z
    .object({
        page: z.coerce.number().int().positive().default(1),
        limit: z.coerce.number().int().positive().max(50).default(DESIGNS_PAGE_SIZE),
    })
    .strict();

export type CreateDesignInput = z.infer<typeof createDesignSchema>;
export type ListDesignsQuery = z.infer<typeof listDesignsQuerySchema>;
