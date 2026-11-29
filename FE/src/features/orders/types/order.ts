import type { AddressInput } from '@/features/addresses/types/address'
import type { Cart } from '@/features/cart/types/cart'
import type { PaginationMeta } from '@/features/catalog/types/catalog'

export type OrderStatus = 'CANCELLED' | 'COMPLETED' | 'CONFIRMED' | 'PENDING' | 'PROCESSING' | 'SHIPPING'
export type PaymentStatus = 'FAILED' | 'PAID' | 'REFUNDED' | 'UNPAID'
export type PaymentMethod = 'COD' | 'MOMO' | 'VNPAY'

export interface OrderItem {
  image: { altText: string | null; secureUrl: string } | null
  lineTotal: string
  name: string
  productId: string | null
  quantity: number
  unitPrice: string
}

export interface ShippingAddress {
  addressLine: string
  province: string
  recipientName: string
  recipientPhone: string
  ward: string | null
}

export interface OrderSummary {
  canCancel: boolean
  createdAt: string
  deliveryDate: string
  id: string
  itemCount: number
  orderNumber: string
  paymentMethod: PaymentMethod
  paymentStatus: PaymentStatus
  previewItems: OrderItem[]
  status: OrderStatus
  totalAmount: string
}

export interface OrderStatusEntry {
  createdAt: string
  fromStatus: OrderStatus | null
  reason: string | null
  toStatus: OrderStatus
}

export interface OrderDetail {
  canCancel: boolean
  createdAt: string
  deliveryDate: string
  deliveryNote: string | null
  discountAmount: string
  history: OrderStatusEntry[]
  id: string
  items: OrderItem[]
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
}

export interface OrderListResult {
  meta: PaginationMeta
  orders: OrderSummary[]
}

/** Báo giá checkout do server tính; FE chỉ hiển thị. */
export interface CheckoutQuote {
  cart: Cart
  discountAmount: string
  freeShippingThreshold: string
  maxDeliveryDate: string
  minDeliveryDate: string
  shippingFee: string
  subtotal: string
  totalAmount: string
}

/** Chọn đúng một trong `addressId` hoặc `address`. Không gửi giá hay phí ship: server tự tính. */
export interface CreateOrderPayload {
  address?: AddressInput
  addressId?: string
  deliveryDate: string
  deliveryNote?: string
  saveAddress: boolean
}

/** Dòng giỏ hàng không đặt được, nằm trong `details.items` của lỗi `INSUFFICIENT_STOCK`. */
export interface StockIssue {
  availableQuantity: number
  maxQuantity: number
  name: string
  productId: string
  requestedQuantity: number
  status: 'INSUFFICIENT_STOCK' | 'OUT_OF_STOCK' | 'UNAVAILABLE'
}
