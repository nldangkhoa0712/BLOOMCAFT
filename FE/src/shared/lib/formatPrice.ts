const vndFormatter = new Intl.NumberFormat('vi-VN', {
  currency: 'VND',
  maximumFractionDigits: 0,
  style: 'currency',
})

/** Chỉ dùng để hiển thị. Giá thực tế do server tính. */
export function formatVnd(price: string): string {
  const value = Number(price)
  return Number.isFinite(value) ? vndFormatter.format(value) : price
}
