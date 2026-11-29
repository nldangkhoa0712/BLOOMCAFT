import type { CreateRecipePayload, RecipeDetail } from '@/features/admin/types/adminRecipe'
import { MAX_RECIPE_ITEMS } from '@/features/admin/utils/adminRecipeHelpers'
import { parseQuantityInput } from '@/features/admin/utils/adminInventoryHelpers'
import { z } from '@/shared/forms/schema'

/** Tiền VND: không âm, tối đa 2 chữ số thập phân; chấp nhận dấu phẩy kiểu Việt Nam. */
const MONEY_PATTERN = /^\d+([.,]\d{1,2})?$/

const moneyField = (label: string) =>
  z
    .string()
    .trim()
    .min(1, `Vui lòng nhập ${label}`)
    .refine((value) => MONEY_PATTERN.test(value), `${label[0]?.toUpperCase() ?? ''}${label.slice(1)} không hợp lệ (tối đa 2 chữ số thập phân)`)

const itemSchema = z.object({
  ingredientId: z.string().min(1, 'Vui lòng chọn nguyên liệu'),
  isSubstitution: z.boolean(),
  quantity: z
    .string()
    .trim()
    .min(1, 'Vui lòng nhập số lượng')
    .refine((value) => {
      const parsed = parseQuantityInput(value, true)
      return parsed !== null && parsed > 0
    }, 'Số lượng phải lớn hơn 0 (tối đa 3 chữ số thập phân)'),
})

export const recipeFormSchema = z
  .object({
    items: z
      .array(itemSchema)
      .min(1, 'Công thức cần ít nhất một nguyên liệu')
      .max(MAX_RECIPE_ITEMS, `Tối đa ${MAX_RECIPE_ITEMS} nguyên liệu`),
    laborCost: moneyField('tiền công'),
    name: z.string().trim().min(1, 'Vui lòng nhập tên công thức').max(200, 'Tên không được vượt quá 200 ký tự'),
    recipeCode: z
      .string()
      .trim()
      .min(1, 'Vui lòng nhập mã công thức')
      .max(50, 'Mã không được vượt quá 50 ký tự')
      .regex(/^[A-Za-z0-9._-]+$/, 'Mã chỉ gồm chữ, số, dấu chấm, gạch dưới và gạch ngang'),
    sellingPrice: moneyField('giá bán'),
  })
  .superRefine((values, context) => {
    const seen = new Set<string>()
    values.items.forEach((item, index) => {
      if (item.ingredientId === '') return
      if (seen.has(item.ingredientId)) {
        context.addIssue({
          code: 'custom',
          message: 'Nguyên liệu này đã có trong công thức',
          path: ['items', index, 'ingredientId'],
        })
      }
      seen.add(item.ingredientId)
    })
  })

export type RecipeFormValues = z.infer<typeof recipeFormSchema>
export type RecipeItemFormValues = RecipeFormValues['items'][number]

export const emptyRecipeItem: RecipeItemFormValues = { ingredientId: '', isSubstitution: false, quantity: '' }

export const emptyRecipeForm: RecipeFormValues = {
  items: [{ ...emptyRecipeItem }],
  laborCost: '0',
  name: '',
  recipeCode: '',
  sellingPrice: '',
}

const toNumber = (value: string): number => Number(value.trim().replace(',', '.'))

export function recipeToFormValues(recipe: RecipeDetail): RecipeFormValues {
  return {
    items: recipe.items.map((item) => ({
      ingredientId: item.ingredientId,
      isSubstitution: item.isSubstitution,
      quantity: String(Number(item.quantity)),
    })),
    laborCost: String(Number(recipe.laborCost)),
    name: recipe.name,
    recipeCode: recipe.recipeCode,
    sellingPrice: String(Number(recipe.sellingPrice)),
  }
}

export function toCreateRecipePayload(values: RecipeFormValues): CreateRecipePayload {
  return {
    items: values.items.map((item) => ({
      ingredientId: item.ingredientId,
      isSubstitution: item.isSubstitution,
      quantity: parseQuantityInput(item.quantity, true) ?? 0,
    })),
    laborCost: toNumber(values.laborCost),
    name: values.name.trim(),
    recipeCode: values.recipeCode.trim(),
    sellingPrice: toNumber(values.sellingPrice),
  }
}

/** Khi sửa không gửi mã công thức vì mã không đổi được; luôn gửi lại toàn bộ nguyên liệu. */
export function toUpdateRecipePayload(values: RecipeFormValues) {
  const { recipeCode: _recipeCode, ...rest } = toCreateRecipePayload(values)
  return rest
}

export const recipeFormFields = ['recipeCode', 'name', 'laborCost', 'sellingPrice'] as const
