import type { AddressInput } from '@/features/addresses/types/address'
import type { Cart } from '@/features/cart/types/cart'
import type { PaginationMeta } from '@/features/catalog/types/catalog'

export type OrderStatus = 'CANCELLED' | 'COMPLETED' | 'CONFIRMED' | 'PENDING' | 'PROCESSING' | 'SHIPPING'
export type PaymentStatus = 'FAILED' | 'PAID' | 'REFUNDED' | 'UNPAID'
export type PaymentMethod = 'COD' | 'MOMO' | 'VNPAY'

export interface OrderItemIngredient {
  name: string
  quantity: string
  unit: string
}

/** Thiết kế AI của dòng `CUSTOM`: lời giải thích và giá lấy từ bản chụp lúc đặt, không tính lại. */
export interface OrderItemDesign {
  explanation: string | null
  laborCost: string | null
  materialCost: string | null
  sellingPrice: string | null
}

export interface OrderItem {
  design: OrderItemDesign | null
  /** Thiết kế AI gốc của dòng `CUSTOM`, để quay lại xem phương án. */
  designId: string | null
  image: { altText: string | null; secureUrl: string } | null
  /** Nguyên liệu của bó hoa thiết kế bằng AI (chỉ dòng `CUSTOM`). */
  ingredients: OrderItemIngredient[] | null
  /** `CUSTOM` là bó hoa thiết kế bằng AI, `STANDARD` là sản phẩm có sẵn. */
  itemType: 'CUSTOM' | 'STANDARD'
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
  /** Đơn đã huỷ nhưng khách đã trả tiền: chờ BloomCraft hoàn tiền. */
  needsRefund: boolean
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

/** Hành trình làm hoa của một bó, chỉ phần khách được xem (bước, trạng thái và ảnh công khai). */
export interface OrderJourney {
  id: string
  itemName: string
  status: 'CANCELLED' | 'COMPLETED' | 'IN_PROGRESS' | 'NOT_STARTED' | 'QC_PENDING' | 'READY'
  steps: Array<{
    code: 'ARRANGING' | 'HANDOVER' | 'PREPARING' | 'QC' | 'READY'
    completedAt: string | null
    photos: Array<{ caption: string | null; secureUrl: string }>
    status: 'COMPLETED' | 'IN_PROGRESS' | 'PENDING' | 'REWORK_REQUIRED'
  }>
  unitNumber: number
}

/** Đường dẫn thanh toán VNPay của một lượt thanh toán. */
export interface PaymentLink {
  expiresAt: string
  orderId: string
  paymentUrl: string
  txnRef: string
}

export interface OrderDetail {
  /** Còn thanh toán (hoặc thanh toán lại) được qua VNPay. */
  canPay: boolean
  canCancel: boolean
  needsRefund: boolean
  /** Hạn thanh toán; chỉ có khi canPay. */
  paymentExpiresAt: string | null
  createdAt: string
  deliveryDate: string
  deliveryNote: string | null
  discountAmount: string
  history: OrderStatusEntry[]
  id: string
  items: OrderItem[]
  /** Rỗng với đơn chưa được xác nhận hoặc đơn cũ. */
  journeys: OrderJourney[]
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

/** Đơn vừa tạo; đơn VNPay kèm đường dẫn thanh toán (
ull với COD hoặc khi chưa tạo được link). */
export interface CreatedOrder extends OrderDetail {
  payment: PaymentLink | null
}

/** Kết quả xác nhận thanh toán khi khách quay về từ VNPay. */
export type PaymentConfirmOutcome = 'FAILED' | 'LATE_PAYMENT' | 'PAID' | 'PENDING_CONFIRMATION'

export interface PaymentConfirmation {
  orderId: string
  orderNumber: string
  outcome: PaymentConfirmOutcome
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
  paymentMethod: Exclude<PaymentMethod, 'MOMO'>
  saveAddress: boolean
}

/** Nguyên liệu của bó hoa không đủ để làm lúc này, nằm trong `details.issues` của lỗi `INSUFFICIENT_INGREDIENTS`. */
export interface IngredientIssue {
  availableQuantity: string
  ingredientId: string
  name: string
  requiredQuantity: string
  status: 'INSUFFICIENT' | 'UNAVAILABLE'
  unit: string
}

/** Báo giá đặt mua bó hoa thiết kế bằng AI. Giá là giá khách đã thấy khi chọn phương án. */
export interface DesignQuote {
  designId: string
  discountAmount: string
  freeShippingThreshold: string
  /** `true` khi thiếu nguyên liệu hoặc phương án này đã được đặt mua: chặn đặt hàng. */
  hasIssues: boolean
  ingredients: OrderItemIngredient[]
  issues: IngredientIssue[]
  maxDeliveryDate: string
  minDeliveryDate: string
  name: string
  price: string
  shippingFee: string
  subtotal: string
  totalAmount: string
  versionId: string
}

export interface CreateDesignOrderPayload extends CreateOrderPayload {
  designId: string
  versionId: string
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
