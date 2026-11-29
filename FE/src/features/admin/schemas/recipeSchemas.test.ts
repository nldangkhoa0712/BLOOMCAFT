import { describe, expect, it } from 'vitest'

import {
  type RecipeFormValues,
  emptyRecipeForm,
  recipeFormSchema,
  recipeToFormValues,
  toCreateRecipePayload,
  toUpdateRecipePayload,
} from '@/features/admin/schemas/recipeSchemas'
import type { RecipeDetail } from '@/features/admin/types/adminRecipe'

const ingredientA = '7e1c6d1e-7b7f-4a3c-9f55-2b5cf3a1f777'
const ingredientB = '8e1c6d1e-7b7f-4a3c-9f55-2b5cf3a1f888'

const valid: RecipeFormValues = {
  items: [
    { ingredientId: ingredientA, isSubstitution: false, quantity: '10' },
    { ingredientId: ingredientB, isSubstitution: true, quantity: '2,5' },
  ],
  laborCost: '50000',
  name: 'Bó hồng pastel',
  recipeCode: 'BH-HONG-PASTEL',
  sellingPrice: '350000',
}

describe('recipeFormSchema', () => {
  it('chấp nhận công thức hợp lệ', () => {
    expect(recipeFormSchema.safeParse(valid).success).toBe(true)
  })

  it('từ chối form trống', () => {
    expect(recipeFormSchema.safeParse(emptyRecipeForm).success).toBe(false)
  })

  it('cần ít nhất một nguyên liệu và tối đa 30', () => {
    expect(recipeFormSchema.safeParse({ ...valid, items: [] }).success).toBe(false)

    const many = Array.from({ length: 31 }, (_, index) => ({
      ingredientId: `id-${index}`,
      isSubstitution: false,
      quantity: '1',
    }))
    expect(recipeFormSchema.safeParse({ ...valid, items: many }).success).toBe(false)
  })

  it('báo lỗi đúng dòng khi nguyên liệu bị trùng', () => {
    const result = recipeFormSchema.safeParse({
      ...valid,
      items: [
        { ingredientId: ingredientA, isSubstitution: false, quantity: '1' },
        { ingredientId: ingredientA, isSubstitution: false, quantity: '2' },
      ],
    })

    expect(result.success).toBe(false)
    if (!result.success) {
      expect(result.error.issues.map((issue) => issue.path.join('.'))).toContain('items.1.ingredientId')
    }
  })

  it.each(['', '0', '-1', 'abc', '1.2345', '1e3'])('từ chối số lượng %j', (quantity) => {
    expect(
      recipeFormSchema.safeParse({ ...valid, items: [{ ingredientId: ingredientA, isSubstitution: false, quantity }] })
        .success,
    ).toBe(false)
  })

  it('từ chối dòng chưa chọn nguyên liệu', () => {
    expect(
      recipeFormSchema.safeParse({ ...valid, items: [{ ingredientId: '', isSubstitution: false, quantity: '1' }] })
        .success,
    ).toBe(false)
  })

  it.each(['', '-1', 'abc', '1.234'])('từ chối tiền %j', (money) => {
    expect(recipeFormSchema.safeParse({ ...valid, laborCost: money }).success).toBe(false)
    expect(recipeFormSchema.safeParse({ ...valid, sellingPrice: money }).success).toBe(false)
  })

  it('từ chối mã công thức sai', () => {
    expect(recipeFormSchema.safeParse({ ...valid, recipeCode: 'có dấu cách' }).success).toBe(false)
    expect(recipeFormSchema.safeParse({ ...valid, recipeCode: '' }).success).toBe(false)
  })
})

describe('chuyển đổi giá trị form', () => {
  it('tạo: đổi chuỗi thành số, chấp nhận dấu phẩy', () => {
    expect(toCreateRecipePayload(valid)).toEqual({
      items: [
        { ingredientId: ingredientA, isSubstitution: false, quantity: 10 },
        { ingredientId: ingredientB, isSubstitution: true, quantity: 2.5 },
      ],
      laborCost: 50000,
      name: 'Bó hồng pastel',
      recipeCode: 'BH-HONG-PASTEL',
      sellingPrice: 350000,
    })
  })

  it('sửa không gửi mã công thức và không gửi chi phí nguyên liệu', () => {
    const payload = toUpdateRecipePayload(valid)

    expect(payload).not.toHaveProperty('recipeCode')
    expect(payload).not.toHaveProperty('materialCost')
    expect(payload.items).toHaveLength(2)
  })

  it('đổi công thức từ server sang giá trị form', () => {
    const recipe: RecipeDetail = {
      createdAt: '2026-11-29T03:00:00.000Z',
      editable: true,
      feasibleNow: true,
      id: 'r1',
      isFeasible: true,
      items: [
        {
          active: true,
          availableQty: '25.000',
          code: 'HONG-DO',
          currentUnitCost: '12000.00',
          enough: true,
          ingredientId: ingredientA,
          ingredientType: 'FLOWER',
          isSubstitution: true,
          name: 'Hồng đỏ',
          quantity: '2.500',
          unit: 'cành',
          unitCostSnapshot: '12000.00',
        },
      ],
      laborCost: '50000.00',
      materialCost: '30000.00',
      name: 'Bó hồng pastel',
      products: [],
      recipeCode: 'BH-HONG-PASTEL',
      recipeSource: 'STANDARD',
      sellingPrice: '350000.50',
    }

    expect(recipeToFormValues(recipe)).toEqual({
      items: [{ ingredientId: ingredientA, isSubstitution: true, quantity: '2.5' }],
      laborCost: '50000',
      name: 'Bó hồng pastel',
      recipeCode: 'BH-HONG-PASTEL',
      sellingPrice: '350000.5',
    })
  })
})
