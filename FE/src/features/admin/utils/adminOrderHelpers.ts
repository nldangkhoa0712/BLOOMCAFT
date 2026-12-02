import type {
  AdminOrderHistoryEntry,
  AdminOrderListParams,
  AdminTargetStatus,
} from '@/features/admin/types/adminOrder'
import type { OrderStatus, PaymentStatus } from '@/features/orders/types/order'

export const ADMIN_ORDERS_PAGE_SIZE = 20

export const orderStatusValues: OrderStatus[] = [
  'PENDING',
  'CONFIRMED',
  'PROCESSING',
  'SHIPPING',
  'COMPLETED',
  'CANCELLED',
]

export const paymentStatusValues: PaymentStatus[] = ['UNPAID', 'PAID', 'FAILED', 'REFUNDED']

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/

function readDate(value: string | null): string | undefined {
  return value !== null && DATE_PATTERN.test(value) ? value : undefined
}

/** Đọc bộ lọc từ URL; giá trị không hợp lệ bị bỏ qua để URL sai không làm hỏng trang. */
export function readOrderListParams(searchParams: URLSearchParams): AdminOrderListParams {
  const page = Number(searchParams.get('page'))
  const status = searchParams.get('status') as OrderStatus | null
  const paymentStatus = searchParams.get('paymentStatus') as PaymentStatus | null

  return {
    deliveryFrom: readDate(searchParams.get('deliveryFrom')),
    deliveryTo: readDate(searchParams.get('deliveryTo')),
    limit: ADMIN_ORDERS_PAGE_SIZE,
    page: Number.isInteger(page) && page > 0 ? page : 1,
    paymentStatus: paymentStatus && paymentStatusValues.includes(paymentStatus) ? paymentStatus : undefined,
    search: searchParams.get('search')?.trim() || undefined,
    status: status && orderStatusValues.includes(status) ? status : undefined,
  }
}

/** `true` khi có bộ lọc nào đang bật (không tính phân trang). */
export function hasOrderFilters(params: AdminOrderListParams): boolean {
  return Boolean(params.search || params.status || params.paymentStatus || params.deliveryFrom || params.deliveryTo)
}

/** Khoảng ngày giao bị ngược (từ sau đến): BE sẽ từ chối, nên chặn ở UI. */
export function isDeliveryRangeInvalid(params: AdminOrderListParams): boolean {
  return Boolean(params.deliveryFrom && params.deliveryTo && params.deliveryFrom > params.deliveryTo)
}

/**
 * Dòng lịch sử có trạng thái đầu bằng trạng thái cuối là ghi chú nội bộ (sửa thông tin giao, thanh toán, hoàn tiền),
 * không phải đổi trạng thái.
 */
export function isDeliveryEditEntry(entry: AdminOrderHistoryEntry): boolean {
  return entry.fromStatus !== null && entry.fromStatus === entry.toStatus
}

export const orderActionLabels: Record<Exclude<AdminTargetStatus, 'CANCELLED'>, string> = {
  COMPLETED: 'Hoàn thành đơn',
  CONFIRMED: 'Xác nhận đơn',
  PROCESSING: 'Bắt đầu chuẩn bị',
  SHIPPING: 'Giao hàng (xuất kho)',
}

export function orderActionDescription(target: Exclude<AdminTargetStatus, 'CANCELLED'>, isCod: boolean): string {
  switch (target) {
    case 'CONFIRMED':
      return 'Đơn hàng sẽ chuyển sang trạng thái Đã xác nhận.'
    case 'PROCESSING':
      return 'Đơn hàng sẽ chuyển sang trạng thái Đang chuẩn bị.'
    case 'SHIPPING':
      return 'Đơn hàng sẽ chuyển sang Đang giao và hệ thống xuất kho (trừ tồn kho) các sản phẩm của đơn. Sau bước này không thể huỷ đơn.'
    case 'COMPLETED':
      return isCod
        ? 'Đơn hàng sẽ hoàn thành và được ghi nhận là Đã thanh toán (COD).'
        : 'Đơn hàng sẽ chuyển sang trạng thái Hoàn thành.'
  }
}
