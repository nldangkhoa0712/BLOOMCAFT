import { z } from 'zod';
import { INGREDIENT_TYPES, MAX_INGREDIENT_QUANTITY, hasAtMostDecimals } from './admin-ingredients.rules';

export const ADMIN_INGREDIENTS_PAGE_SIZE = 20;

const noteSchema = z.string().trim().min(1).max(500);

const codeSchema = z
    .string()
    .trim()
    .min(1)
    .max(50)
    .regex(/^[A-Za-z0-9._-]+$/, 'Mã chỉ gồm chữ, số, dấu chấm, gạch dưới và gạch ngang');

const unitCostSchema = z
    .number()
    .min(0, 'Đơn giá không được âm')
    .max(999_999_999_999, 'Đơn giá quá lớn')
    .refine((value) => hasAtMostDecimals(value, 2), { message: 'Đơn giá tối đa 2 chữ số thập phân' });

const quantityFields = {
    positive: z
        .number()
        .positive('Số lượng phải lớn hơn 0')
        .max(MAX_INGREDIENT_QUANTITY, 'Số lượng quá lớn')
        .refine((value) => hasAtMostDecimals(value, 3), { message: 'Số lượng tối đa 3 chữ số thập phân' }),
    nonNegative: z
        .number()
        .min(0, 'Số lượng không được âm')
        .max(MAX_INGREDIENT_QUANTITY, 'Số lượng quá lớn')
        .refine((value) => hasAtMostDecimals(value, 3), { message: 'Số lượng tối đa 3 chữ số thập phân' }),
};

const optionalColor = z
    .string()
    .trim()
    .max(50)
    .transform((value) => (value === '' ? null : value))
    .nullable();

export const ingredientParamsSchema = z.object({ ingredientId: z.string().uuid() });

export const ingredientListQuerySchema = z
    .object({
        page: z.coerce.number().int().positive().default(1),
        limit: z.coerce.number().int().positive().max(100).default(ADMIN_INGREDIENTS_PAGE_SIZE),
        search: z.string().trim().min(1).max(200).optional(),
        type: z.enum(INGREDIENT_TYPES).optional(),
    })
    .strict();

export const ingredientLedgerQuerySchema = z
    .object({
        page: z.coerce.number().int().positive().default(1),
        limit: z.coerce.number().int().positive().max(100).default(ADMIN_INGREDIENTS_PAGE_SIZE),
    })
    .strict();

export const createIngredientSchema = z
    .object({
        code: codeSchema,
        name: z.string().trim().min(1).max(200),
        ingredientType: z.enum(INGREDIENT_TYPES),
        color: optionalColor.optional(),
        unit: z.string().trim().min(1).max(30),
        unitCost: unitCostSchema,
        isActive: z.boolean().default(true),
    })
    .strict();

/** Mã nguyên liệu không đổi sau khi tạo vì được công thức và sổ kho tham chiếu. */
export const updateIngredientSchema = z
    .object({
        name: z.string().trim().min(1).max(200).optional(),
        ingredientType: z.enum(INGREDIENT_TYPES).optional(),
        color: optionalColor.optional(),
        unit: z.string().trim().min(1).max(30).optional(),
        unitCost: unitCostSchema.optional(),
        isActive: z.boolean().optional(),
    })
    .strict()
    .refine((value) => Object.keys(value).length > 0, { message: 'Cần ít nhất một trường để cập nhật' });

export const receiveIngredientSchema = z
    .object({ quantity: quantityFields.positive, note: noteSchema.optional() })
    .strict();

/** Kiểm kê: đặt lại tồn thực tế; bắt buộc có lý do. */
export const adjustIngredientSchema = z
    .object({ newOnHandQty: quantityFields.nonNegative, note: noteSchema })
    .strict();

export type IngredientListQuery = z.infer<typeof ingredientListQuerySchema>;
export type IngredientLedgerQuery = z.infer<typeof ingredientLedgerQuerySchema>;
export type CreateIngredientInput = z.infer<typeof createIngredientSchema>;
export type UpdateIngredientInput = z.infer<typeof updateIngredientSchema>;
export type ReceiveIngredientInput = z.infer<typeof receiveIngredientSchema>;
export type AdjustIngredientInput = z.infer<typeof adjustIngredientSchema>;
