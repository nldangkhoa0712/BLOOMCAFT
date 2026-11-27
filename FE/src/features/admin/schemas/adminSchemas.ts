import type { CategoryPayload, ProductPayload } from '@/features/admin/types/admin'
import { z } from '@/shared/forms/schema'

const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

export const productStatusValues = ['DRAFT', 'ACTIVE', 'INACTIVE'] as const

export const productFormSchema = z.object({
  categoryIds: z.array(z.string()),
  description: z.string().trim().max(5000, 'Mô tả tối đa 5000 ký tự'),
  name: z.string().trim().min(1, 'Nhập tên sản phẩm').max(200, 'Tên tối đa 200 ký tự'),
  price: z
    .string()
    .trim()
    .regex(/^\d{1,12}(\.\d{1,2})?$/, 'Giá không hợp lệ (số không âm, tối đa 2 chữ số thập phân)'),
  sku: z
    .string()
    .trim()
    .min(1, 'Nhập SKU')
    .max(50, 'SKU tối đa 50 ký tự')
    .regex(/^[A-Za-z0-9._-]+$/, 'SKU chỉ gồm chữ, số, dấu chấm, gạch dưới và gạch ngang'),
  slug: z
    .string()
    .trim()
    .min(1, 'Nhập slug')
    .max(220, 'Slug tối đa 220 ký tự')
    .regex(slugPattern, 'Slug chỉ gồm chữ thường không dấu, số và dấu gạch ngang'),
  status: z.enum(productStatusValues),
})

export type ProductFormValues = z.infer<typeof productFormSchema>

export const categoryFormSchema = z.object({
  description: z.string().trim().max(5000, 'Mô tả tối đa 5000 ký tự'),
  isActive: z.boolean(),
  name: z.string().trim().min(1, 'Nhập tên danh mục').max(150, 'Tên tối đa 150 ký tự'),
  /** Chuỗi rỗng nghĩa là không có danh mục cha. */
  parentId: z.string(),
  slug: z
    .string()
    .trim()
    .min(1, 'Nhập slug')
    .max(180, 'Slug tối đa 180 ký tự')
    .regex(slugPattern, 'Slug chỉ gồm chữ thường không dấu, số và dấu gạch ngang'),
})

export type CategoryFormValues = z.infer<typeof categoryFormSchema>

export function toProductPayload(values: ProductFormValues): ProductPayload {
  return {
    categoryIds: values.categoryIds,
    description: values.description === '' ? null : values.description,
    name: values.name,
    price: Number(values.price),
    sku: values.sku,
    slug: values.slug,
    status: values.status,
  }
}

export function toCategoryPayload(values: CategoryFormValues): CategoryPayload {
  return {
    description: values.description === '' ? null : values.description,
    isActive: values.isActive,
    name: values.name,
    parentId: values.parentId === '' ? null : values.parentId,
    slug: values.slug,
  }
}
