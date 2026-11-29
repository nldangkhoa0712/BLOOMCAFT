import { describe, expect, it } from 'vitest'

import {
  addressFormSchema,
  addressToFormValues,
  emptyAddressFormValues,
  normalizePhone,
  toAddressInput,
} from '@/features/addresses/schemas/addressSchemas'

const valid = {
  addressLine: '12 Nguyễn Huệ',
  label: 'Nhà',
  province: 'TP. Hồ Chí Minh',
  recipientName: 'Nguyễn Văn A',
  recipientPhone: '0901234567',
  ward: 'Bến Nghé',
}

describe('addressFormSchema', () => {
  it('chấp nhận địa chỉ hợp lệ', () => {
    expect(addressFormSchema.safeParse(valid).success).toBe(true)
  })

  it('từ chối form trống', () => {
    expect(addressFormSchema.safeParse(emptyAddressFormValues).success).toBe(false)
  })

  it.each(['0901 234 567', '090-123-4567', '+84901234567', '(028) 3822 1234'])('chấp nhận số điện thoại %j', (phone) => {
    expect(addressFormSchema.safeParse({ ...valid, recipientPhone: phone }).success).toBe(true)
  })

  it.each(['12345', 'abcdefghij', '+1 202 555 0100', '9012345678'])('từ chối số điện thoại %j', (phone) => {
    expect(addressFormSchema.safeParse({ ...valid, recipientPhone: phone }).success).toBe(false)
  })

  it('khớp quy tắc chuẩn hóa của BE', () => {
    expect(normalizePhone('090 123.4567')).toBe('0901234567')
  })
})

describe('chuyển đổi giá trị form', () => {
  it('ô tùy chọn để trống được gửi là null và cắt khoảng trắng', () => {
    expect(toAddressInput({ ...valid, label: '  ', ward: '', recipientName: '  An  ' })).toMatchObject({
      label: null,
      recipientName: 'An',
      ward: null,
    })
  })

  it('đổi địa chỉ từ server sang giá trị form', () => {
    expect(
      addressToFormValues({
        ...valid,
        id: 'x',
        isDefault: false,
        label: null,
        ward: null,
      }),
    ).toMatchObject({ label: '', ward: '' })
  })
})
