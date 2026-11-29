import type {
  CreateIngredientPayload,
  Ingredient,
  UpdateIngredientPayload,
} from '@/features/admin/types/adminInventory'
import { z } from '@/shared/forms/schema'

/** Đơn giá VND: không âm, tối đa 2 chữ số thập phân; chấp nhận dấu phẩy kiểu Việt Nam. */
const MONEY_PATTERN = /^\d+([.,]\d{1,2})?$/

export const ingredientFormSchema = z.object({
  code: z
    .string()
    .trim()
    .min(1, 'Vui lòng nhập mã nguyên liệu')
    .max(50, 'Mã không được vượt quá 50 ký tự')
    .regex(/^[A-Za-z0-9._-]+$/, 'Mã chỉ gồm chữ, số, dấu chấm, gạch dưới và gạch ngang'),
  color: z.string().trim().max(50, 'Màu không được vượt quá 50 ký tự'),
  ingredientType: z.enum(['FLOWER', 'WRAPPING', 'ACCESSORY']),
  isActive: z.boolean(),
  name: z.string().trim().min(1, 'Vui lòng nhập tên nguyên liệu').max(200, 'Tên không được vượt quá 200 ký tự'),
  unit: z.string().trim().min(1, 'Vui lòng nhập đơn vị tính').max(30, 'Đơn vị không được vượt quá 30 ký tự'),
  unitCost: z
    .string()
    .trim()
    .min(1, 'Vui lòng nhập đơn giá')
    .refine((value) => MONEY_PATTERN.test(value), 'Đơn giá không hợp lệ (tối đa 2 chữ số thập phân)'),
})

export type IngredientFormValues = z.infer<typeof ingredientFormSchema>

export const emptyIngredientForm: IngredientFormValues = {
  code: '',
  color: '',
  ingredientType: 'FLOWER',
  isActive: true,
  name: '',
  unit: '',
  unitCost: '0',
}

export function ingredientToFormValues(ingredient: Ingredient): IngredientFormValues {
  return {
    code: ingredient.code,
    color: ingredient.color ?? '',
    ingredientType: ingredient.ingredientType,
    isActive: ingredient.isActive,
    name: ingredient.name,
    unit: ingredient.unit,
    unitCost: String(Number(ingredient.unitCost)),
  }
}

const toNumber = (value: string): number => Number(value.trim().replace(',', '.'))

export function toCreatePayload(values: IngredientFormValues): CreateIngredientPayload {
  return {
    code: values.code.trim(),
    color: values.color.trim() === '' ? null : values.color.trim(),
    ingredientType: values.ingredientType,
    isActive: values.isActive,
    name: values.name.trim(),
    unit: values.unit.trim(),
    unitCost: toNumber(values.unitCost),
  }
}

/** Khi sửa không gửi `code` vì mã không đổi được. */
export function toUpdatePayload(values: IngredientFormValues): UpdateIngredientPayload {
  const { code: _code, ...rest } = toCreatePayload(values)
  return rest
}

export const ingredientFormFields = ['code', 'name', 'ingredientType', 'color', 'unit', 'unitCost', 'isActive'] as const
