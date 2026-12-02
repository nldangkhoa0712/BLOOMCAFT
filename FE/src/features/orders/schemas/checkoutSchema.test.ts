import { describe, expect, it } from 'vitest'

import {
  type CheckoutFormValues,
  NEW_ADDRESS_VALUE,
  createCheckoutSchema,
  defaultCheckoutValues,
  toCreateOrderPayload,
} from '@/features/orders/schemas/checkoutSchema'

const range = { max: '2026-12-29', min: '2026-11-30' }
const schema = createCheckoutSchema(range)

const savedId = 'b75659a2-2a83-47a5-93ad-37ebfd2224cf'

function values(overrides: Partial<CheckoutFormValues> = {}): CheckoutFormValues {
  return { ...defaultCheckoutValues({ defaultAddressId: savedId, deliveryDate: range.min }), ...overrides }
}

const filledAddress = {
  addressLine: '12 Nguyễn Huệ',
  label: '',
  province: 'TP. Hồ Chí Minh',
  recipientName: 'Nguyễn Văn A',
  recipientPhone: '0901 234 567',
  ward: '',
}

describe('checkoutSchema', () => {
  it('chọn địa chỉ đã lưu thì không cần nhập địa chỉ mới', () => {
    expect(schema.safeParse(values()).success).toBe(true)
  })

  it('nhập địa chỉ mới thì bắt buộc đủ trường và báo lỗi đúng đường dẫn', () => {
    const result = schema.safeParse(values({ addressId: NEW_ADDRESS_VALUE }))

    expect(result.success).toBe(false)
    if (!result.success) {
      const paths = result.error.issues.map((issue) => issue.path.join('.'))
      expect(paths).toEqual(
        expect.arrayContaining(['address.recipientName', 'address.recipientPhone', 'address.province', 'address.addressLine']),
      )
    }
  })

  it('chấp nhận địa chỉ mới hợp lệ', () => {
    expect(schema.safeParse(values({ address: filledAddress, addressId: NEW_ADDRESS_VALUE })).success).toBe(true)
  })

  it('từ chối số điện thoại sai định dạng', () => {
    const result = schema.safeParse(
      values({ address: { ...filledAddress, recipientPhone: '12345' }, addressId: NEW_ADDRESS_VALUE }),
    )

    expect(result.success).toBe(false)
  })

  it.each(['2026-11-29', '2026-12-30', '', '2026-01-01'])('từ chối ngày giao %j ngoài khoảng cho phép', (deliveryDate) => {
    expect(schema.safeParse(values({ deliveryDate })).success).toBe(false)
  })

  it('chấp nhận ngày đầu và cuối của khoảng', () => {
    expect(schema.safeParse(values({ deliveryDate: range.min })).success).toBe(true)
    expect(schema.safeParse(values({ deliveryDate: range.max })).success).toBe(true)
  })

  it('giới hạn ghi chú 500 ký tự', () => {
    expect(schema.safeParse(values({ deliveryNote: 'a'.repeat(500) })).success).toBe(true)
    expect(schema.safeParse(values({ deliveryNote: 'a'.repeat(501) })).success).toBe(false)
  })
})

describe('toCreateOrderPayload', () => {
  it('địa chỉ đã lưu chỉ gửi addressId và không lưu lại', () => {
    expect(toCreateOrderPayload(values({ saveAddress: true }))).toEqual({
      addressId: savedId,
      deliveryDate: range.min,
      paymentMethod: 'COD',
      saveAddress: false,
    })
  })

  it('gửi phương thức thanh toán khách chọn', () => {
    expect(toCreateOrderPayload(values({ paymentMethod: 'VNPAY' }))).toMatchObject({ paymentMethod: 'VNPAY' })
  })

  it('địa chỉ mới gửi nội dung đã chuẩn hóa và cờ lưu địa chỉ', () => {
    const payload = toCreateOrderPayload(
      values({ address: filledAddress, addressId: NEW_ADDRESS_VALUE, deliveryNote: '  Gọi trước 15 phút  ', saveAddress: true }),
    )

    expect(payload).toEqual({
      address: {
        addressLine: '12 Nguyễn Huệ',
        label: null,
        province: 'TP. Hồ Chí Minh',
        recipientName: 'Nguyễn Văn A',
        recipientPhone: '0901 234 567',
        ward: null,
      },
      deliveryDate: range.min,
      deliveryNote: 'Gọi trước 15 phút',
      paymentMethod: 'COD',
      saveAddress: true,
    })
    expect(payload).not.toHaveProperty('addressId')
  })

  it('bỏ ghi chú khi để trống', () => {
    expect(toCreateOrderPayload(values({ deliveryNote: '   ' }))).not.toHaveProperty('deliveryNote')
  })
})
