import { z } from 'zod';

export const PRODUCT_STATUSES = ['DRAFT', 'ACTIVE', 'INACTIVE'] as const;
export const MAX_PRODUCT_IMAGES = 8;

const slugSchema = z
    .string()
    .trim()
    .toLowerCase()
    .min(1)
    .max(180)
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Slug chỉ gồm chữ thường, số và dấu gạch ngang');

const optionalText = z
    .string()
    .trim()
    .max(5000)
    .transform((value) => (value === '' ? null : value))
    .nullable();

const priceSchema = z
    .number()
    .min(0, 'Giá không được âm')
    .max(999_999_999_999, 'Giá quá lớn')
    .refine((value) => Math.abs(value * 100 - Math.round(value * 100)) < 1e-6, {
        message: 'Giá tối đa 2 chữ số thập phân',
    });

const uuidSchema = z.string().uuid();

export const idParamsSchema = z.object({ id: uuidSchema });
export const imageParamsSchema = z.object({ id: uuidSchema, imageId: uuidSchema });

// ---------- Category ----------

const categoryFields = {
    name: z.string().trim().min(1).max(150),
    slug: slugSchema,
    description: optionalText,
    parentId: uuidSchema.nullable(),
    isActive: z.boolean(),
};

export const createCategorySchema = z
    .object({
        name: categoryFields.name,
        slug: categoryFields.slug.optional(),
        description: categoryFields.description.optional(),
        parentId: categoryFields.parentId.optional(),
        isActive: categoryFields.isActive.optional(),
    })
    .strict();

export const updateCategorySchema = z
    .object({
        name: categoryFields.name.optional(),
        slug: categoryFields.slug.optional(),
        description: categoryFields.description.optional(),
        parentId: categoryFields.parentId.optional(),
        isActive: categoryFields.isActive.optional(),
    })
    .strict()
    .refine((value) => Object.keys(value).length > 0, { message: 'Cần ít nhất một trường để cập nhật' });

export type CreateCategoryInput = z.infer<typeof createCategorySchema>;
export type UpdateCategoryInput = z.infer<typeof updateCategorySchema>;

// ---------- Product ----------

const skuSchema = z
    .string()
    .trim()
    .min(1)
    .max(50)
    .regex(/^[A-Za-z0-9._-]+$/, 'SKU chỉ gồm chữ, số, dấu chấm, gạch dưới và gạch ngang');

const categoryIdsSchema = z.array(uuidSchema).max(20).refine((ids) => new Set(ids).size === ids.length, {
    message: 'Danh sách danh mục bị trùng',
});

export const createProductSchema = z
    .object({
        sku: skuSchema,
        name: z.string().trim().min(1).max(200),
        slug: slugSchema.max(220).optional(),
        description: optionalText.optional(),
        price: priceSchema,
        status: z.enum(PRODUCT_STATUSES).default('DRAFT'),
        categoryIds: categoryIdsSchema.default([]),
    })
    .strict();

export const updateProductSchema = z
    .object({
        sku: skuSchema.optional(),
        name: z.string().trim().min(1).max(200).optional(),
        slug: slugSchema.max(220).optional(),
        description: optionalText.optional(),
        price: priceSchema.optional(),
        status: z.enum(PRODUCT_STATUSES).optional(),
        categoryIds: categoryIdsSchema.optional(),
    })
    .strict()
    .refine((value) => Object.keys(value).length > 0, { message: 'Cần ít nhất một trường để cập nhật' });

export const adminProductListQuerySchema = z
    .object({
        page: z.coerce.number().int().positive().default(1),
        limit: z.coerce.number().int().positive().max(100).default(20),
        search: z.string().trim().min(1).max(200).optional(),
        status: z.enum(PRODUCT_STATUSES).optional(),
    })
    .strict();

export type CreateProductInput = z.infer<typeof createProductSchema>;
export type UpdateProductInput = z.infer<typeof updateProductSchema>;
export type AdminProductListQuery = z.infer<typeof adminProductListQuerySchema>;

// ---------- Product images ----------

export const uploadImageBodySchema = z
    .object({ altText: z.string().trim().max(255).optional() })
    .strict();

export const updateImageSchema = z
    .object({
        altText: z
            .string()
            .trim()
            .max(255)
            .transform((value) => (value === '' ? null : value))
            .nullable()
            .optional(),
        isPrimary: z.literal(true).optional(),
    })
    .strict()
    .refine((value) => Object.keys(value).length > 0, { message: 'Cần ít nhất một trường để cập nhật' });

export const reorderImagesSchema = z
    .object({
        imageIds: z
            .array(uuidSchema)
            .min(1)
            .max(MAX_PRODUCT_IMAGES)
            .refine((ids) => new Set(ids).size === ids.length, { message: 'Danh sách ảnh bị trùng' }),
    })
    .strict();

export type UpdateImageInput = z.infer<typeof updateImageSchema>;
