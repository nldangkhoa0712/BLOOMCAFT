/** Số địa chỉ tối đa mỗi người được lưu (khớp giới hạn của BE). */
export const MAX_ADDRESSES = 10

export interface Address {
  addressLine: string
  id: string
  isDefault: boolean
  label: string | null
  province: string
  recipientName: string
  recipientPhone: string
  ward: string | null
}

/** Dữ liệu gửi lên BE khi tạo hoặc sửa địa chỉ. */
export interface AddressInput {
  addressLine: string
  label: string | null
  province: string
  recipientName: string
  recipientPhone: string
  ward: string | null
}
