/** Ghép địa chỉ hiển thị một dòng: địa chỉ cụ thể, phường/xã (nếu có), tỉnh/thành phố. */
export function formatAddressLine(address: {
  addressLine: string
  province: string
  ward: string | null
}): string {
  return [address.addressLine, address.ward, address.province].filter(Boolean).join(', ')
}
