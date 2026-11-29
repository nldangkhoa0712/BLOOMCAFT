import { describe, expect, it } from 'vitest'

import type { OrderStatus } from '@/features/orders/types/order'
import {
  amountToFreeShipping,
  orderStatusLabels,
  orderStatusStyles,
} from '@/features/orders/utils/orderStatus'

const statuses: OrderStatus[] = ['PENDING', 'CONFIRMED', 'PROCESSING', 'SHIPPING', 'COMPLETED', 'CANCELLED']

describe('orderStatus', () => {
  it('mọi trạng thái đều có nhãn tiếng Việt và kiểu hiển thị', () => {
    for (const status of statuses) {
      expect(orderStatusLabels[status]).toBeTruthy()
      expect(orderStatusStyles[status].bg).toBeTruthy()
      expect(orderStatusStyles[status].color).toBeTruthy()
    }
  })

  it('chỉ dùng token của design system, không dùng mã màu trực tiếp', () => {
    for (const status of statuses) {
      for (const value of Object.values(orderStatusStyles[status])) {
        expect(value).not.toMatch(/^#|rgb|hsl/i)
      }
    }
  })

  it('tính số tiền còn thiếu để miễn phí vận chuyển', () => {
    expect(amountToFreeShipping('350000.00', '500000.00')).toBe(150000)
    expect(amountToFreeShipping('500000.00', '500000.00')).toBeNull()
    expect(amountToFreeShipping('800000.00', '500000.00')).toBeNull()
    expect(amountToFreeShipping('abc', '500000.00')).toBeNull()
  })
})
