import type { PaginationMeta } from '@/features/catalog/types/catalog'
import type {
  OrderItem,
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
  ShippingAddress,
} from '@/features/orders/types/order'

/** Bộ lọc danh sách đơn của admin; đồng bộ với query string trên URL. */
export interface AdminOrderListParams {
  deliveryFrom?: string | undefined
  deliveryTo?: string | undefined
  limit?: number | undefined
  page?: number | undefined
  paymentStatus?: PaymentStatus | undefined
  search?: string | undefined
  status?: OrderStatus | undefined
}

export interface AdminOrderSummary {
  createdAt: string
  customerEmail: string
  deliveryDate: string
  id: string
  itemCount: number
  /** Đơn đã huỷ nhưng khách đã trả tiền: cần hoàn tiền thủ công. */
  needsRefund: boolean
  orderNumber: string
  paymentMethod: PaymentMethod
  paymentStatus: PaymentStatus
  recipientName: string
  recipientPhone: string
  status: OrderStatus
  totalAmount: string
}

export interface AdminOrderListResult {
  meta: PaginationMeta
  orders: AdminOrderSummary[]
}

/** Các trạng thái đích admin được chọn (không có `PENDING` vì không đi lùi về đó). */
export type AdminTargetStatus = 'CANCELLED' | 'COMPLETED' | 'CONFIRMED' | 'PROCESSING' | 'SHIPPING'

export interface AdminOrderHistoryEntry {
  changedBy: { fullName: string; id: string } | null
  createdAt: string
  fromStatus: OrderStatus | null
  reason: string | null
  toStatus: OrderStatus
}

export interface AdminOrderDetail {
  /** Được sửa địa chỉ hoặc ngày giao (đơn chưa giao). */
  canEditDelivery: boolean
  createdAt: string
  customer: { email: string; fullName: string; id: string }
  deliveryDate: string
  /** Khoảng ngày giao hợp lệ khi đổi ngày, do server quyết định. */
  deliveryDateRange: { max: string; min: string }
  deliveryNote: string | null
  discountAmount: string
  history: AdminOrderHistoryEntry[]
  id: string
  items: OrderItem[]
  /** Đơn đã huỷ nhưng khách đã trả tiền: admin hoàn tiền rồi bấm xác nhận. */
  needsRefund: boolean
  orderNumber: string
  paymentMethod: PaymentMethod
  paymentStatus: PaymentStatus
  recipientName: string
  recipientPhone: string
  shippingAddress: ShippingAddress
  shippingFee: string
  status: OrderStatus
  subtotal: string
  totalAmount: string
  /** Thao tác đang được phép với đơn: bước kế tiếp (nếu có) và có huỷ được không. */
  transitions: { canCancel: boolean; next: AdminTargetStatus | null }
}

/** Địa chỉ giao gửi lên khi sửa đơn: không có nhãn vì đơn không dùng nhãn của sổ địa chỉ. */
export interface UpdateOrderDeliveryAddress {
  addressLine: string
  province: string
  recipientName: string
  recipientPhone: string
  ward: string | null
}

/** Sửa địa chỉ và/hoặc ngày giao; chỉ gửi phần thật sự thay đổi, lý do bắt buộc. */
export interface UpdateOrderDeliveryPayload {
  address?: UpdateOrderDeliveryAddress | undefined
  deliveryDate?: string | undefined
  reason: string
}

/** Xác nhận đã hoàn tiền thủ công; lý do (mã giao dịch hoàn, ghi chú) là tuỳ chọn. */
export interface RefundOrderPayload {
  reason?: string | undefined
}

export interface UpdateOrderStatusPayload {
  reason?: string | undefined
  status: AdminTargetStatus
}
