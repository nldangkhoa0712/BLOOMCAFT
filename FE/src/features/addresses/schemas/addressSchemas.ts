import type { Address, AddressInput } from '@/features/addresses/types/address'
import { z } from '@/shared/forms/schema'

/** Số điện thoại Việt Nam, khớp quy tắc của BE: bắt đầu bằng 0 hoặc +84, tổng 10-11 chữ số. */
const PHONE_PATTERN = /^(?:\+84|0)\d{9,10}$/

export function normalizePhone(value: string): string {
  return value.replace(/[\s.\-()]/g, '')
}

export const addressFormSchema = z.object({
  addressLine: z
    .string()
    .trim()
    .min(1, 'Vui lòng nhập địa chỉ cụ thể')
    .max(500, 'Địa chỉ không được vượt quá 500 ký tự'),
  label: z.string().trim().max(50, 'Nhãn không được vượt quá 50 ký tự'),
  province: z
    .string()
    .trim()
    .min(1, 'Vui lòng nhập tỉnh/thành phố')
    .max(150, 'Tỉnh/thành phố không được vượt quá 150 ký tự'),
  recipientName: z
    .string()
    .trim()
    .min(1, 'Vui lòng nhập tên người nhận')
    .max(150, 'Tên người nhận không được vượt quá 150 ký tự'),
  recipientPhone: z
    .string()
    .trim()
    .min(1, 'Vui lòng nhập số điện thoại')
    .refine((value) => PHONE_PATTERN.test(normalizePhone(value)), 'Số điện thoại chưa đúng định dạng'),
  ward: z.string().trim().max(150, 'Phường/xã không được vượt quá 150 ký tự'),
})

/** Form sổ địa chỉ: các trường địa chỉ nằm dưới `address` để dùng chung `AddressFieldsGroup` với form checkout. */
export const addressBookFormSchema = z.object({
  address: addressFormSchema,
  isDefault: z.boolean(),
})

export type AddressFormValues = z.infer<typeof addressFormSchema>
export type AddressBookFormValues = z.infer<typeof addressBookFormSchema>

export const emptyAddressFormValues: AddressFormValues = {
  addressLine: '',
  label: '',
  province: '',
  recipientName: '',
  recipientPhone: '',
  ward: '',
}

export function addressToFormValues(address: Address): AddressFormValues {
  return {
    addressLine: address.addressLine,
    label: address.label ?? '',
    province: address.province,
    recipientName: address.recipientName,
    recipientPhone: address.recipientPhone,
    ward: address.ward ?? '',
  }
}

/** Chuỗi rỗng của ô tùy chọn được gửi là `null`; số điện thoại được cắt khoảng trắng đầu cuối. */
export function toAddressInput(values: AddressFormValues): AddressInput {
  return {
    addressLine: values.addressLine.trim(),
    label: values.label.trim() === '' ? null : values.label.trim(),
    province: values.province.trim(),
    recipientName: values.recipientName.trim(),
    recipientPhone: values.recipientPhone.trim(),
    ward: values.ward.trim() === '' ? null : values.ward.trim(),
  }
}

/** Tên các trường của form địa chỉ, dùng để ánh xạ lỗi validate từ server về đúng ô nhập. */
export const addressFieldNames = [
  'recipientName',
  'recipientPhone',
  'province',
  'ward',
  'addressLine',
  'label',
] as const satisfies ReadonlyArray<keyof AddressFormValues>
