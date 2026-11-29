import type { OrderStatus, PaymentMethod, PaymentStatus } from '@/features/orders/types/order'

export const orderStatusLabels: Record<OrderStatus, string> = {
  CANCELLED: 'Đã huỷ',
  COMPLETED: 'Hoàn thành',
  CONFIRMED: 'Đã xác nhận',
  PENDING: 'Chờ xác nhận',
  PROCESSING: 'Đang chuẩn bị',
  SHIPPING: 'Đang giao',
}

export const paymentStatusLabels: Record<PaymentStatus, string> = {
  FAILED: 'Thanh toán thất bại',
  PAID: 'Đã thanh toán',
  REFUNDED: 'Đã hoàn tiền',
  UNPAID: 'Chưa thanh toán',
}

export const paymentMethodLabels: Record<PaymentMethod, string> = {
  COD: 'Thanh toán khi nhận hàng (COD)',
  MOMO: 'Ví MoMo',
  VNPAY: 'VNPay',
}

/** Chỉ dùng token của design system; cặp nền/chữ giữ đủ độ tương phản ở cả Light và Dark Mode. */
export const orderStatusStyles: Record<OrderStatus, { bg: string; borderColor: string; color: string }> = {
  CANCELLED: { bg: 'background.secondary', borderColor: 'border.default', color: 'text.muted' },
  COMPLETED: { bg: 'accent.sage', borderColor: 'accent.sage', color: 'accent.onSage' },
  CONFIRMED: { bg: 'primary.soft', borderColor: 'primary.main', color: 'primary.onSoft' },
  PENDING: { bg: 'accent.peach', borderColor: 'accent.peach', color: 'accent.onPeach' },
  PROCESSING: { bg: 'primary.soft', borderColor: 'primary.main', color: 'primary.onSoft' },
  SHIPPING: { bg: 'primary.soft', borderColor: 'primary.main', color: 'primary.onSoft' },
}

/** Số tiền còn thiếu để được miễn phí vận chuyển; `null` khi đã được miễn phí hoặc dữ liệu không hợp lệ. */
export function amountToFreeShipping(subtotal: string, threshold: string): number | null {
  const remaining = Number(threshold) - Number(subtotal)
  return Number.isFinite(remaining) && remaining > 0 ? remaining : null
}
