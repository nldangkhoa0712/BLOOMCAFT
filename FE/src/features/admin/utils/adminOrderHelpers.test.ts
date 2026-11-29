import { describe, expect, it } from 'vitest'

import {
  ADMIN_ORDERS_PAGE_SIZE,
  hasOrderFilters,
  isDeliveryRangeInvalid,
  orderActionDescription,
  orderActionLabels,
  orderStatusValues,
  readOrderListParams,
} from '@/features/admin/utils/adminOrderHelpers'

describe('readOrderListParams', () => {
  it('mặc định trang 1, 20 dòng và không có bộ lọc', () => {
    const params = readOrderListParams(new URLSearchParams())

    expect(params).toMatchObject({ limit: ADMIN_ORDERS_PAGE_SIZE, page: 1 })
    expect(hasOrderFilters(params)).toBe(false)
  })

  it('đọc đủ bộ lọc hợp lệ từ URL', () => {
    const params = readOrderListParams(
      new URLSearchParams(
        'page=3&status=SHIPPING&paymentStatus=PAID&deliveryFrom=2026-12-01&deliveryTo=2026-12-31&search=%20BC-26%20',
      ),
    )

    expect(params).toEqual({
      deliveryFrom: '2026-12-01',
      deliveryTo: '2026-12-31',
      limit: 20,
      page: 3,
      paymentStatus: 'PAID',
      search: 'BC-26',
      status: 'SHIPPING',
    })
    expect(hasOrderFilters(params)).toBe(true)
  })

  it('bỏ qua giá trị sai trên URL thay vì làm hỏng trang', () => {
    const params = readOrderListParams(
      new URLSearchParams('page=-2&status=LA&paymentStatus=XYZ&deliveryFrom=01/12/2026&search=%20%20'),
    )

    expect(params).toMatchObject({
      deliveryFrom: undefined,
      page: 1,
      paymentStatus: undefined,
      search: undefined,
      status: undefined,
    })
  })

  it('page không phải số nguyên về trang 1', () => {
    expect(readOrderListParams(new URLSearchParams('page=1.5')).page).toBe(1)
    expect(readOrderListParams(new URLSearchParams('page=abc')).page).toBe(1)
  })

  it('mỗi trạng thái đơn đều là giá trị hợp lệ', () => {
    for (const status of orderStatusValues) {
      expect(readOrderListParams(new URLSearchParams(`status=${status}`)).status).toBe(status)
    }
  })
})

describe('isDeliveryRangeInvalid', () => {
  it('phát hiện khoảng ngày ngược', () => {
    expect(isDeliveryRangeInvalid({ deliveryFrom: '2026-12-31', deliveryTo: '2026-12-01' })).toBe(true)
  })

  it('khoảng hợp lệ hoặc thiếu một đầu thì không lỗi', () => {
    expect(isDeliveryRangeInvalid({ deliveryFrom: '2026-12-01', deliveryTo: '2026-12-31' })).toBe(false)
    expect(isDeliveryRangeInvalid({ deliveryFrom: '2026-12-01', deliveryTo: '2026-12-01' })).toBe(false)
    expect(isDeliveryRangeInvalid({ deliveryFrom: '2026-12-01' })).toBe(false)
    expect(isDeliveryRangeInvalid({})).toBe(false)
  })
})

describe('nhãn hành động', () => {
  it('mỗi bước tiến đều có nhãn và mô tả', () => {
    for (const target of ['CONFIRMED', 'PROCESSING', 'SHIPPING', 'COMPLETED'] as const) {
      expect(orderActionLabels[target]).toBeTruthy()
      expect(orderActionDescription(target, true)).toBeTruthy()
    }
  })

  it('cảnh báo xuất kho và không huỷ được khi giao hàng', () => {
    const text = orderActionDescription('SHIPPING', true)

    expect(text).toContain('xuất kho')
    expect(text).toContain('không thể huỷ')
  })

  it('chỉ đơn COD hoàn thành mới ghi nhận đã thanh toán', () => {
    expect(orderActionDescription('COMPLETED', true)).toContain('Đã thanh toán')
    expect(orderActionDescription('COMPLETED', false)).not.toContain('Đã thanh toán')
  })
})
