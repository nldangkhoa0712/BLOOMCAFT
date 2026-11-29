import { describe, expect, it } from 'vitest'

import {
  emptyIngredientForm,
  ingredientFormSchema,
  ingredientToFormValues,
  toCreatePayload,
  toUpdatePayload,
} from '@/features/admin/schemas/ingredientSchemas'
import type { Ingredient } from '@/features/admin/types/adminInventory'

const valid = {
  code: 'HONG-DO',
  color: 'Đỏ',
  ingredientType: 'FLOWER' as const,
  isActive: true,
  name: 'Hồng đỏ',
  unit: 'cành',
  unitCost: '12000',
}

const ingredient: Ingredient = {
  availableQty: '10.500',
  code: 'HONG-DO',
  color: null,
  createdAt: '2026-11-29T03:00:00.000Z',
  id: 'x',
  ingredientType: 'WRAPPING',
  isActive: false,
  name: 'Giấy kraft',
  onHandQty: '12.500',
  reservedQty: '2.000',
  unit: 'mét',
  unitCost: '2500.50',
  updatedAt: '2026-11-29T03:00:00.000Z',
}

describe('ingredientFormSchema', () => {
  it('chấp nhận dữ liệu hợp lệ', () => {
    expect(ingredientFormSchema.safeParse(valid).success).toBe(true)
  })

  it('từ chối form trống', () => {
    expect(ingredientFormSchema.safeParse(emptyIngredientForm).success).toBe(false)
  })

  it.each(['có dấu cách', 'mã/lạ', ''])('từ chối mã %j', (code) => {
    expect(ingredientFormSchema.safeParse({ ...valid, code }).success).toBe(false)
  })

  it.each(['12000', '12000.5', '12000,50', '0'])('chấp nhận đơn giá %j', (unitCost) => {
    expect(ingredientFormSchema.safeParse({ ...valid, unitCost }).success).toBe(true)
  })

  it.each(['', '-1', 'abc', '1.234', '1,234', '1e3'])('từ chối đơn giá %j', (unitCost) => {
    expect(ingredientFormSchema.safeParse({ ...valid, unitCost }).success).toBe(false)
  })

  it('từ chối loại lạ', () => {
    expect(ingredientFormSchema.safeParse({ ...valid, ingredientType: 'LA' }).success).toBe(false)
  })
})

describe('chuyển đổi giá trị form', () => {
  it('tạo: màu trống thành null, đơn giá dấu phẩy thành số', () => {
    expect(toCreatePayload({ ...valid, color: '  ', unitCost: '12000,5' })).toEqual({
      code: 'HONG-DO',
      color: null,
      ingredientType: 'FLOWER',
      isActive: true,
      name: 'Hồng đỏ',
      unit: 'cành',
      unitCost: 12000.5,
    })
  })

  it('sửa không gửi mã', () => {
    const payload = toUpdatePayload(valid)

    expect(payload).not.toHaveProperty('code')
    expect(payload).toMatchObject({ name: 'Hồng đỏ', unitCost: 12000 })
  })

  it('đổi nguyên liệu từ server sang giá trị form', () => {
    expect(ingredientToFormValues(ingredient)).toEqual({
      code: 'HONG-DO',
      color: '',
      ingredientType: 'WRAPPING',
      isActive: false,
      name: 'Giấy kraft',
      unit: 'mét',
      unitCost: '2500.5',
    })
  })
})
