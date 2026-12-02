import type { PaymentConfirmOutcome, PaymentStatus } from '@/features/orders/types/order'
import { paymentStatusLabels } from '@/features/orders/utils/orderStatus'

/** Nhãn trạng thái thanh toán; đơn đã huỷ mà khách đã trả hiện rõ là đang chờ hoàn tiền. */
export function paymentStatusText(order: { needsRefund: boolean; paymentStatus: PaymentStatus }): string {
  return order.needsRefund ? 'Đã thanh toán, đang chờ hoàn tiền' : paymentStatusLabels[order.paymentStatus]
}

/** Thời gian còn lại dạng `mm:ss`; không âm. */
export function formatCountdown(remainingMs: number): string {
  const totalSeconds = Math.max(0, Math.ceil(remainingMs / 1000))
  const minutes = Math.floor(totalSeconds / 60)
  const seconds = totalSeconds % 60
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
}

/** Chỉ lấy các tham số `vnp_*` VNPay gắn vào Return URL, giữ nguyên giá trị để BE kiểm tra chữ ký. */
export function vnpayParamsFrom(search: URLSearchParams): Record<string, string> {
  const params: Record<string, string> = {}
  search.forEach((value, key) => {
    if (key.startsWith('vnp_')) params[key] = value
  })
  return params
}

export interface PaymentResultCopy {
  description: string
  title: string
  /** `success` dùng nền sage, `warning` dùng nền peach, `neutral` dùng nền phụ. */
  tone: 'neutral' | 'success' | 'warning'
}

/** Nội dung trang kết quả theo kết quả BE xác nhận. */
export function paymentResultCopy(outcome: PaymentConfirmOutcome): PaymentResultCopy {
  switch (outcome) {
    case 'PAID':
      return {
        description: 'BloomCraft đã nhận được thanh toán và sẽ sớm xác nhận đơn hàng của bạn.',
        title: 'Thanh toán thành công',
        tone: 'success',
      }
    case 'FAILED':
      return {
        description: 'Giao dịch không thành công hoặc đã bị huỷ nên đơn hàng đã được huỷ và số lượng hoa giữ chỗ được trả lại. Bạn có thể đặt lại bất cứ lúc nào.',
        title: 'Thanh toán không thành công',
        tone: 'warning',
      }
    case 'LATE_PAYMENT':
      return {
        description: 'Đơn hàng đã bị huỷ trước khi thanh toán được ghi nhận. BloomCraft sẽ hoàn tiền cho bạn, vui lòng chờ nhân viên xử lý.',
        title: 'Đã nhận thanh toán sau khi đơn bị huỷ',
        tone: 'warning',
      }
    case 'PENDING_CONFIRMATION':
      return {
        description: 'Chưa xác nhận được kết quả từ VNPay. Vui lòng không thanh toán lại, hãy kiểm tra lại sau ít phút trong chi tiết đơn hàng.',
        title: 'Đang chờ xác nhận thanh toán',
        tone: 'neutral',
      }
  }
}
