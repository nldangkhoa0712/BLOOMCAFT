export type CartLineStatus = 'INSUFFICIENT_STOCK' | 'OK' | 'OUT_OF_STOCK' | 'UNAVAILABLE'

export interface CartItem {
  availableQuantity: number
  image: { altText: string | null; secureUrl: string } | null
  lineTotal: string
  /** Số lượng tối đa được phép đặt cho dòng này (min của tồn khả dụng và giới hạn mỗi dòng). */
  maxQuantity: number
  name: string
  price: string
  productId: string
  quantity: number
  slug: string
  status: CartLineStatus
}

export interface Cart {
  /** `true` khi có dòng hết hàng, thiếu hàng hoặc ngừng bán: chặn thanh toán. */
  hasIssues: boolean
  itemCount: number
  items: CartItem[]
  subtotal: string
}
