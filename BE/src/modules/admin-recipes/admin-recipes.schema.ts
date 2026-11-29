import { z } from 'zod';
import { MAX_INGREDIENT_QUANTITY, hasAtMostDecimals } from '../admin-ingredients/admin-ingredients.rules';
import { MAX_RECIPE_ITEMS, RECIPE_SOURCES } from './admin-recipes.rules';

export const ADMIN_RECIPES_PAGE_SIZE = 20;

const uuidSchema = z.string().uuid();

const codeSchema = z
    .string()
    .trim()
    .min(1)
    .max(50)
    .regex(/^[A-Za-z0-9._-]+$/, 'Mã chỉ gồm chữ, số, dấu chấm, gạch dưới và gạch ngang');

const moneySchema = z
    .number()
    .min(0, 'Số tiền không được âm')
    .max(999_999_999_999, 'Số tiền quá lớn')
    .refine((value) => hasAtMostDecimals(value, 2), { message: 'Số tiền tối đa 2 chữ số thập phân' });

const itemSchema = z
    .object({
        ingredientId: uuidSchema,
        quantity: z
            .number()
            .positive('Số lượng phải lớn hơn 0')
            .max(MAX_INGREDIENT_QUANTITY, 'Số lượng quá lớn')
            .refine((value) => hasAtMostDecimals(value, 3), { message: 'Số lượng tối đa 3 chữ số thập phân' }),
        isSubstitution: z.boolean().default(false),
    })
    .strict();

const itemsSchema = z
    .array(itemSchema)
    .min(1, 'Công thức cần ít nhất một nguyên liệu')
    .max(MAX_RECIPE_ITEMS, `Tối đa ${MAX_RECIPE_ITEMS} nguyên liệu`)
    .refine((items) => new Set(items.map((item) => item.ingredientId)).size === items.length, {
        message: 'Một nguyên liệu chỉ xuất hiện một lần trong công thức',
    });

export const recipeParamsSchema = z.object({ recipeId: uuidSchema });

export const recipeListQuerySchema = z
    .object({
        page: z.coerce.number().int().positive().default(1),
        limit: z.coerce.number().int().positive().max(100).default(ADMIN_RECIPES_PAGE_SIZE),
        search: z.string().trim().min(1).max(200).optional(),
        source: z.enum(RECIPE_SOURCES).optional(),
    })
    .strict();

export const createRecipeSchema = z
    .object({
        recipeCode: codeSchema,
        name: z.string().trim().min(1).max(200),
        laborCost: moneySchema,
        sellingPrice: moneySchema,
        items: itemsSchema,
    })
    .strict();

/** Mã công thức không đổi sau khi tạo. Gửi `items` thì thay toàn bộ danh sách nguyên liệu. */
export const updateRecipeSchema = z
    .object({
        name: z.string().trim().min(1).max(200).optional(),
        laborCost: moneySchema.optional(),
        sellingPrice: moneySchema.optional(),
        items: itemsSchema.optional(),
    })
    .strict()
    .refine((value) => Object.keys(value).length > 0, { message: 'Cần ít nhất một trường để cập nhật' });

/** Thay toàn bộ danh sách sản phẩm dùng công thức này; mỗi sản phẩm chỉ có một công thức mặc định. */
export const setRecipeProductsSchema = z
    .object({
        products: z
            .array(z.object({ productId: uuidSchema, isDefault: z.boolean().default(false) }).strict())
            .max(50, 'Tối đa 50 sản phẩm')
            .refine((links) => new Set(links.map((link) => link.productId)).size === links.length, {
                message: 'Một sản phẩm chỉ xuất hiện một lần',
            }),
    })
    .strict();

export type RecipeListQuery = z.infer<typeof recipeListQuerySchema>;
export type CreateRecipeInput = z.infer<typeof createRecipeSchema>;
export type UpdateRecipeInput = z.infer<typeof updateRecipeSchema>;
export type SetRecipeProductsInput = z.infer<typeof setRecipeProductsSchema>;
