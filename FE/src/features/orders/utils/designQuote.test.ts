import { describe, expect, it } from 'vitest'

import { parseIngredientIssues } from '@/features/orders/api/orderService'
import type { DesignQuote } from '@/features/orders/types/order'
import { toCheckoutQuote } from '@/features/orders/utils/designQuote'
import { ingredientIssueText } from '@/features/orders/utils/ingredientIssue'

const versionId = '2e1c6d1e-7b7f-4a3c-9f55-2b5cf3a1f222'
const ingredientId = '7e1c6d1e-7b7f-4a3c-9f55-2b5cf3a1f777'

const quote: DesignQuote = {
  designId: 'b75659a2-2a83-47a5-93ad-37ebfd2224cf',
  discountAmount: '0.00',
  freeShippingThreshold: '500000.00',
  hasIssues: false,
  ingredients: [{ name: 'Hồng pastel', quantity: '10.000', unit: 'cành' }],
  issues: [],
  maxDeliveryDate: '2026-12-29',
  minDeliveryDate: '2026-11-30',
  name: 'Bó hồng dịu dàng',
  price: '212000.00',
  shippingFee: '30000.00',
  subtotal: '212000.00',
  totalAmount: '242000.00',
  versionId,
}

describe('toCheckoutQuote', () => {
  it('chuyển báo giá thiết kế thành checkout một dòng, giữ nguyên số tiền từ server', () => {
    const result = toCheckoutQuote(quote)

    expect(result.cart.items).toHaveLength(1)
    expect(result.cart.items[0]).toMatchObject({ name: 'Bó hồng dịu dàng', quantity: 1, lineTotal: '212000.00', productId: versionId })
    expect(result).toMatchObject({ subtotal: '212000.00', shippingFee: '30000.00', totalAmount: '242000.00' })
    expect(result.cart.hasIssues).toBe(false)
  })

  it('có vấn đề thì chặn đặt hàng', () => {
    expect(toCheckoutQuote({ ...quote, hasIssues: true }).cart.hasIssues).toBe(true)
  })
})

describe('nguyên liệu thiếu', () => {
  const issue = {
    availableQuantity: '3.000',
    ingredientId,
    name: 'Hồng pastel',
    requiredQuantity: '10.000',
    status: 'INSUFFICIENT' as const,
    unit: 'cành',
  }

  it('mô tả rõ nguyên liệu thiếu và nguyên liệu ngừng dùng', () => {
    expect(ingredientIssueText(issue)).toBe('Hồng pastel: cần 10.000 cành, hiện chỉ còn 3.000')
    expect(ingredientIssueText({ ...issue, status: 'UNAVAILABLE' })).toBe('Hồng pastel: không còn được sử dụng')
  })

  it('đọc details của lỗi INSUFFICIENT_INGREDIENTS, sai cấu trúc thì trả mảng rỗng', () => {
    expect(parseIngredientIssues({ issues: [issue] })).toEqual([issue])
    expect(parseIngredientIssues({ issues: 'x' })).toEqual([])
    expect(parseIngredientIssues(undefined)).toEqual([])
  })
})
