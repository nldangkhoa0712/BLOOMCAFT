import { describe, expect, it } from 'vitest'

import {
  INVENTORY_PAGE_SIZE,
  formatQuantity,
  formatSignedQuantity,
  ingredientTypeLabels,
  ingredientTypeValues,
  parseQuantityInput,
  readIngredientParams,
  readStockParams,
  stockFilterLabels,
  transactionTypeLabels,
} from '@/features/admin/utils/adminInventoryHelpers'

describe('parseQuantityInput', () => {
  it('thành phẩm chỉ nhận số nguyên không âm', () => {
    expect(parseQuantityInput('12', false)).toBe(12)
    expect(parseQuantityInput(' 0 ', false)).toBe(0)
    for (const value of ['', '1.5', '1,5', '-3', 'abc', '1e3', '12 sản phẩm']) {
      expect(parseQuantityInput(value, false)).toBeNull()
    }
  })

  it('nguyên liệu nhận tối đa 3 chữ số thập phân, chấp nhận dấu phẩy', () => {
    expect(parseQuantityInput('2.5', true)).toBe(2.5)
    expect(parseQuantityInput('2,5', true)).toBe(2.5)
    expect(parseQuantityInput('0.001', true)).toBe(0.001)
    expect(parseQuantityInput('7', true)).toBe(7)
    for (const value of ['', '1.2345', '-1', 'x', '1..2', '1,2,3']) {
      expect(parseQuantityInput(value, true)).toBeNull()
    }
  })
})

describe('định dạng số lượng', () => {
  it('bỏ số 0 thừa và dùng dấu phẩy thập phân kiểu Việt Nam', () => {
    expect(formatQuantity('12.500')).toBe('12,5')
    expect(formatQuantity('0.000')).toBe('0')
    expect(formatQuantity(1234)).toBe('1.234')
  })

  it('giữ nguyên giá trị không phải số', () => {
    expect(formatQuantity('abc')).toBe('abc')
  })

  it('chênh lệch có dấu rõ ràng', () => {
    expect(formatSignedQuantity(5)).toBe('+5')
    expect(formatSignedQuantity(-2)).toBe('-2')
    expect(formatSignedQuantity('2.500')).toBe('+2,5')
    expect(formatSignedQuantity('-0.250')).toBe('-0,25')
    expect(formatSignedQuantity(0)).toBe('0')
  })
})

describe('đọc bộ lọc từ URL', () => {
  it('tồn kho thành phẩm: mặc định và giá trị hợp lệ', () => {
    expect(readStockParams(new URLSearchParams())).toEqual({
      limit: INVENTORY_PAGE_SIZE,
      page: 1,
      search: undefined,
      stock: undefined,
    })
    expect(readStockParams(new URLSearchParams('page=3&stock=OUT&search=%20hồng%20'))).toEqual({
      limit: INVENTORY_PAGE_SIZE,
      page: 3,
      search: 'hồng',
      stock: 'OUT',
    })
  })

  it('bỏ qua giá trị sai thay vì làm hỏng trang', () => {
    expect(readStockParams(new URLSearchParams('page=0&stock=LOW&search=%20'))).toMatchObject({
      page: 1,
      search: undefined,
      stock: undefined,
    })
    expect(readIngredientParams(new URLSearchParams('page=x&type=LA'))).toMatchObject({
      page: 1,
      type: undefined,
    })
  })

  it('nguyên liệu: nhận từng loại hợp lệ', () => {
    for (const type of ingredientTypeValues) {
      expect(readIngredientParams(new URLSearchParams(`type=${type}`)).type).toBe(type)
    }
  })
})

describe('nhãn hiển thị', () => {
  it('mọi loại nguyên liệu, giao dịch và tình trạng tồn đều có nhãn tiếng Việt', () => {
    for (const type of ingredientTypeValues) expect(ingredientTypeLabels[type]).toBeTruthy()
    for (const label of Object.values(transactionTypeLabels)) expect(label).toBeTruthy()
    expect(stockFilterLabels.IN).toBe('Còn hàng')
    expect(stockFilterLabels.OUT).toBe('Hết hàng')
  })
})
