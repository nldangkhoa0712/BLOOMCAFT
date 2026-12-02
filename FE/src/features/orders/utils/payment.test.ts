import { describe, expect, it } from 'vitest'

import { formatCountdown, paymentResultCopy, paymentStatusText, vnpayParamsFrom } from '@/features/orders/utils/payment'

describe('paymentStatusText', () => {
  it('đơn huỷ đã trả tiền hiện chờ hoàn tiền', () => {
    expect(paymentStatusText({ needsRefund: true, paymentStatus: 'PAID' })).toBe('Đã thanh toán, đang chờ hoàn tiền')
  })

  it('các trường hợp khác dùng nhãn trạng thái thường', () => {
    expect(paymentStatusText({ needsRefund: false, paymentStatus: 'PAID' })).toBe('Đã thanh toán')
    expect(paymentStatusText({ needsRefund: false, paymentStatus: 'UNPAID' })).toBe('Chưa thanh toán')
    expect(paymentStatusText({ needsRefund: false, paymentStatus: 'REFUNDED' })).toBe('Đã hoàn tiền')
  })
})

describe('formatCountdown', () => {
  it('định dạng mm:ss, làm tròn lên và không âm', () => {
    expect(formatCountdown(15 * 60_000)).toBe('15:00')
    expect(formatCountdown(61_000)).toBe('01:01')
    expect(formatCountdown(500)).toBe('00:01')
    expect(formatCountdown(0)).toBe('00:00')
    expect(formatCountdown(-5000)).toBe('00:00')
  })
})

describe('vnpayParamsFrom', () => {
  it('chỉ lấy tham số vnp_ và giữ nguyên giá trị đã giải mã', () => {
    const search = new URLSearchParams('vnp_Amount=100&vnp_OrderInfo=Thanh+toan+don&other=1&vnp_SecureHash=abc')
    expect(vnpayParamsFrom(search)).toEqual({
      vnp_Amount: '100',
      vnp_OrderInfo: 'Thanh toan don',
      vnp_SecureHash: 'abc',
    })
  })

  it('không có tham số vnp_ thì rỗng', () => {
    expect(vnpayParamsFrom(new URLSearchParams('a=1'))).toEqual({})
  })
})

describe('paymentResultCopy', () => {
  it('mỗi kết quả có tiêu đề và sắc thái riêng', () => {
    expect(paymentResultCopy('PAID')).toMatchObject({ title: 'Thanh toán thành công', tone: 'success' })
    expect(paymentResultCopy('FAILED').tone).toBe('warning')
    expect(paymentResultCopy('LATE_PAYMENT').tone).toBe('warning')
    expect(paymentResultCopy('PENDING_CONFIRMATION').tone).toBe('neutral')
  })
})
