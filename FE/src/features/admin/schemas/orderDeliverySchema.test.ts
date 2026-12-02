import { describe, expect, it } from 'vitest'

import {
  buildDeliveryPayload,
  createOrderDeliverySchema,
  deliveryFormDefaults,
} from '@/features/admin/schemas/orderDeliverySchema'

const order = {
  deliveryDate: '2026-12-05',
  deliveryDateRange: { max: '2027-01-01', min: '2026-12-03' },
  recipientName: 'Nguyễn Văn A',
  recipientPhone: '0901234567',
  shippingAddress: {
    addressLine: '12 Nguyễn Huệ',
    province: 'TP. Hồ Chí Minh',
    recipientName: 'Nguyễn Văn A',
    recipientPhone: '0901234567',
    ward: null,
  },
}

describe('deliveryFormDefaults', () => {
  it('điền sẵn địa chỉ và ngày hiện tại, ward null thành chuỗi rỗng, lý do để trống', () => {
    expect(deliveryFormDefaults(order)).toEqual({
      address: {
        addressLine: '12 Nguyễn Huệ',
        label: '',
        province: 'TP. Hồ Chí Minh',
        recipientName: 'Nguyễn Văn A',
        recipientPhone: '0901234567',
        ward: '',
      },
      deliveryDate: '2026-12-05',
      reason: '',
    })
  })
})

describe('createOrderDeliverySchema', () => {
  const schema = createOrderDeliverySchema(order)
  const valid = { ...deliveryFormDefaults(order), reason: 'Khách đổi lịch' }

  it('chấp nhận giá trị hiện tại kèm lý do', () => {
    expect(schema.safeParse(valid).success).toBe(true)
  })

  it('cho giữ nguyên ngày cũ dù đã ngoài khoảng mới', () => {
    const old = { ...order, deliveryDate: '2026-11-01' }
    const result = createOrderDeliverySchema(old).safeParse({ ...deliveryFormDefaults(old), reason: 'Sửa số nhà' })

    expect(result.success).toBe(true)
  })

  it('từ chối ngày mới ngoài khoảng cho phép', () => {
    const early = schema.safeParse({ ...valid, deliveryDate: '2026-12-02' })
    const late = schema.safeParse({ ...valid, deliveryDate: '2027-01-02' })

    expect(early.success).toBe(false)
    expect(late.success).toBe(false)
  })

  it('chấp nhận hai đầu của khoảng', () => {
    expect(schema.safeParse({ ...valid, deliveryDate: '2026-12-03' }).success).toBe(true)
    expect(schema.safeParse({ ...valid, deliveryDate: '2027-01-01' }).success).toBe(true)
  })

  it('từ chối thiếu ngày hoặc lý do ngắn', () => {
    expect(schema.safeParse({ ...valid, deliveryDate: '' }).success).toBe(false)
    expect(schema.safeParse({ ...valid, reason: 'ab' }).success).toBe(false)
    expect(schema.safeParse({ ...valid, reason: '   ' }).success).toBe(false)
  })

  it('từ chối lý do dài quá 500 ký tự', () => {
    expect(schema.safeParse({ ...valid, reason: 'a'.repeat(501) }).success).toBe(false)
  })

  it('kiểm tra các trường địa chỉ như checkout', () => {
    const blank = schema.safeParse({ ...valid, address: { ...valid.address, addressLine: '  ' } })
    const badPhone = schema.safeParse({ ...valid, address: { ...valid.address, recipientPhone: '123' } })

    expect(blank.success).toBe(false)
    expect(badPhone.success).toBe(false)
  })
})

describe('buildDeliveryPayload', () => {
  const base = { ...deliveryFormDefaults(order), reason: '  Khách đổi lịch  ' }

  it('không có thay đổi thì trả null', () => {
    expect(buildDeliveryPayload(base, order)).toBeNull()
  })

  it('chỉ đổi ngày thì chỉ gửi ngày và lý do đã cắt khoảng trắng', () => {
    expect(buildDeliveryPayload({ ...base, deliveryDate: '2026-12-06' }, order)).toEqual({
      deliveryDate: '2026-12-06',
      reason: 'Khách đổi lịch',
    })
  })

  it('chỉ đổi địa chỉ thì gửi địa chỉ không có nhãn, ward rỗng thành null', () => {
    const payload = buildDeliveryPayload(
      { ...base, address: { ...base.address, addressLine: ' 99 Lê Lợi ' } },
      order,
    )

    expect(payload).toEqual({
      address: {
        addressLine: '99 Lê Lợi',
        province: 'TP. Hồ Chí Minh',
        recipientName: 'Nguyễn Văn A',
        recipientPhone: '0901234567',
        ward: null,
      },
      reason: 'Khách đổi lịch',
    })
    expect(payload).not.toHaveProperty('deliveryDate')
    expect(payload?.address).not.toHaveProperty('label')
  })

  it('đổi cả hai thì gửi cả hai', () => {
    const payload = buildDeliveryPayload(
      { ...base, address: { ...base.address, ward: 'Phường Bến Nghé' }, deliveryDate: '2026-12-06' },
      order,
    )

    expect(payload?.deliveryDate).toBe('2026-12-06')
    expect(payload?.address?.ward).toBe('Phường Bến Nghé')
  })

  it('SĐT chỉ khác khoảng trắng thì không tính là thay đổi', () => {
    expect(
      buildDeliveryPayload({ ...base, address: { ...base.address, recipientPhone: '0901 234 567' } }, order),
    ).toBeNull()
  })
})
