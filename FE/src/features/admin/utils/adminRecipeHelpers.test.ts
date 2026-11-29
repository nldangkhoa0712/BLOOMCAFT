import { describe, expect, it } from 'vitest'

import {
  RECIPES_PAGE_SIZE,
  estimateMargin,
  estimateMaterialCost,
  readRecipeParams,
  recipeSourceLabels,
  recipeSourceValues,
} from '@/features/admin/utils/adminRecipeHelpers'

describe('readRecipeParams', () => {
  it('mặc định trang 1, 20 dòng và không có bộ lọc', () => {
    expect(readRecipeParams(new URLSearchParams())).toEqual({
      limit: RECIPES_PAGE_SIZE,
      page: 1,
      search: undefined,
      source: undefined,
    })
  })

  it('đọc bộ lọc hợp lệ', () => {
    expect(readRecipeParams(new URLSearchParams('page=2&source=AI_CUSTOM&search=%20hồng%20'))).toEqual({
      limit: RECIPES_PAGE_SIZE,
      page: 2,
      search: 'hồng',
      source: 'AI_CUSTOM',
    })
  })

  it('bỏ qua giá trị sai thay vì làm hỏng trang', () => {
    expect(readRecipeParams(new URLSearchParams('page=0&source=LA&search=%20'))).toMatchObject({
      page: 1,
      search: undefined,
      source: undefined,
    })
  })

  it('mọi nguồn công thức đều có nhãn', () => {
    for (const source of recipeSourceValues) expect(recipeSourceLabels[source]).toBeTruthy()
  })
})

describe('estimateMaterialCost', () => {
  it('cộng số lượng nhân đơn giá của từng dòng', () => {
    expect(
      estimateMaterialCost([
        { quantity: '10', unitCost: '12000.00' },
        { quantity: '2,5', unitCost: '4000.00' },
      ]),
    ).toBe(130000)
  })

  it('bỏ qua dòng chưa chọn nguyên liệu hoặc số lượng chưa hợp lệ', () => {
    expect(
      estimateMaterialCost([
        { quantity: '10', unitCost: undefined },
        { quantity: '', unitCost: '12000.00' },
        { quantity: 'abc', unitCost: '12000.00' },
        { quantity: '1', unitCost: '5000.00' },
      ]),
    ).toBe(5000)
  })

  it('không sai số số thực khi cộng nhiều dòng lẻ', () => {
    const lines = Array.from({ length: 10 }, () => ({ quantity: '0.1', unitCost: '0.30' }))

    expect(estimateMaterialCost(lines)).toBe(0.3)
  })

  it('không có dòng nào thì bằng 0', () => {
    expect(estimateMaterialCost([])).toBe(0)
  })
})

describe('estimateMargin', () => {
  it('giá bán trừ nguyên liệu và tiền công', () => {
    expect(estimateMargin({ labor: 50000, material: 130000, selling: 350000 })).toBe(170000)
  })

  it('có thể âm khi giá bán thấp hơn chi phí', () => {
    expect(estimateMargin({ labor: 50000, material: 130000, selling: 100000 })).toBe(-80000)
  })

  it('chưa đủ dữ liệu thì trả null', () => {
    expect(estimateMargin({ labor: null, material: 1, selling: 10 })).toBeNull()
    expect(estimateMargin({ labor: 1, material: 1, selling: null })).toBeNull()
  })
})
