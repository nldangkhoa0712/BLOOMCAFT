import type { CheckoutQuote, DesignQuote } from '@/features/orders/types/order'

/**
 * Chuyển báo giá bó hoa thiết kế sang dạng `CheckoutQuote` để dùng lại nguyên form thanh toán (địa chỉ, ngày giao,
 * tóm tắt đơn). Bó hoa chỉ có một dòng, số lượng 1; `productId` chỉ làm khoá hiển thị nên dùng id phiên bản.
 */
export function toCheckoutQuote(quote: DesignQuote): CheckoutQuote {
  return {
    cart: {
      hasIssues: quote.hasIssues,
      itemCount: 1,
      items: [
        {
          availableQuantity: 1,
          image: null,
          lineTotal: quote.price,
          maxQuantity: 1,
          name: quote.name,
          price: quote.price,
          productId: quote.versionId,
          quantity: 1,
          slug: '',
          status: 'OK',
        },
      ],
      subtotal: quote.subtotal,
    },
    discountAmount: quote.discountAmount,
    freeShippingThreshold: quote.freeShippingThreshold,
    maxDeliveryDate: quote.maxDeliveryDate,
    minDeliveryDate: quote.minDeliveryDate,
    shippingFee: quote.shippingFee,
    subtotal: quote.subtotal,
    totalAmount: quote.totalAmount,
  }
}
