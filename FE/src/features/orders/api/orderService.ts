import type { AxiosInstance } from 'axios'
import { z } from 'zod'

import { cartSchema } from '@/features/cart/api/cartService'
import type {
  CheckoutQuote,
  CreatedOrder,
  CreateDesignOrderPayload,
  CreateOrderPayload,
  DesignQuote,
  IngredientIssue,
  OrderDetail,
  OrderListResult,
  PaymentConfirmation,
  PaymentLink,
  StockIssue,
} from '@/features/orders/types/order'
import { apiClient } from '@/shared/api/client'
import { apiSuccessSchema } from '@/shared/api/contracts'
import { normalizeApiError } from '@/shared/api/errors'

export const orderStatusSchema = z.enum(['CANCELLED', 'COMPLETED', 'CONFIRMED', 'PENDING', 'PROCESSING', 'SHIPPING'])
export const paymentStatusSchema = z.enum(['FAILED', 'PAID', 'REFUNDED', 'UNPAID'])
export const paymentMethodSchema = z.enum(['COD', 'MOMO', 'VNPAY'])

const ingredientSchema = z.object({ name: z.string(), quantity: z.string(), unit: z.string() })

/** Thông tin thiết kế AI của dòng custom: lời giải thích và giá lấy từ bản chụp lúc đặt. */
const itemDesignSchema = z.object({
  explanation: z.string().nullable(),
  laborCost: z.string().nullable(),
  materialCost: z.string().nullable(),
  sellingPrice: z.string().nullable(),
})

export const orderItemSchema = z.object({
  design: itemDesignSchema.nullable().default(null),
  designId: z.string().uuid().nullable().default(null),
  image: z.object({ altText: z.string().nullable(), secureUrl: z.string().url() }).nullable(),
  ingredients: z.array(ingredientSchema).nullable().default(null),
  itemType: z.enum(['CUSTOM', 'STANDARD']).default('STANDARD'),
  lineTotal: z.string(),
  name: z.string(),
  productId: z.string().uuid().nullable(),
  quantity: z.number().int().positive(),
  unitPrice: z.string(),
})

const orderSummarySchema = z.object({
  canCancel: z.boolean(),
  needsRefund: z.boolean().default(false),
  createdAt: z.string(),
  deliveryDate: z.string(),
  id: z.string().uuid(),
  itemCount: z.number().int().nonnegative(),
  orderNumber: z.string(),
  paymentMethod: paymentMethodSchema,
  paymentStatus: paymentStatusSchema,
  previewItems: z.array(orderItemSchema),
  status: orderStatusSchema,
  totalAmount: z.string(),
})

const paymentLinkSchema = z.object({
  expiresAt: z.string(),
  orderId: z.string().uuid(),
  paymentUrl: z.string().url(),
  txnRef: z.string(),
})

const orderDetailSchema = z.object({
  canCancel: z.boolean(),
  canPay: z.boolean().default(false),
  needsRefund: z.boolean().default(false),
  paymentExpiresAt: z.string().nullable().default(null),
  createdAt: z.string(),
  deliveryDate: z.string(),
  deliveryNote: z.string().nullable(),
  discountAmount: z.string(),
  history: z.array(
    z.object({
      createdAt: z.string(),
      fromStatus: orderStatusSchema.nullable(),
      reason: z.string().nullable(),
      toStatus: orderStatusSchema,
    }),
  ),
  id: z.string().uuid(),
  items: z.array(orderItemSchema),
  journeys: z
    .array(
      z.object({
        id: z.string().uuid(),
        itemName: z.string(),
        status: z.enum(['CANCELLED', 'COMPLETED', 'IN_PROGRESS', 'NOT_STARTED', 'QC_PENDING', 'READY']),
        steps: z.array(
          z.object({
            code: z.enum(['ARRANGING', 'HANDOVER', 'PREPARING', 'QC', 'READY']),
            completedAt: z.string().nullable(),
            photos: z.array(z.object({ caption: z.string().nullable(), secureUrl: z.string() })),
            status: z.enum(['COMPLETED', 'IN_PROGRESS', 'PENDING', 'REWORK_REQUIRED']),
          }),
        ),
        unitNumber: z.number().int().positive(),
      }),
    )
    .default([]),
  orderNumber: z.string(),
  paymentMethod: paymentMethodSchema,
  paymentStatus: paymentStatusSchema,
  recipientName: z.string(),
  recipientPhone: z.string(),
  shippingAddress: z.object({
    addressLine: z.string(),
    province: z.string(),
    recipientName: z.string(),
    recipientPhone: z.string(),
    ward: z.string().nullable(),
  }),
  shippingFee: z.string(),
  status: orderStatusSchema,
  subtotal: z.string(),
  totalAmount: z.string(),
})

const createdOrderSchema = orderDetailSchema.extend({ payment: paymentLinkSchema.nullable().default(null) })

const paymentConfirmationSchema = z.object({
  orderId: z.string().uuid(),
  orderNumber: z.string(),
  outcome: z.enum(['FAILED', 'LATE_PAYMENT', 'PAID', 'PENDING_CONFIRMATION']),
})

const checkoutQuoteSchema = z.object({
  cart: cartSchema,
  discountAmount: z.string(),
  freeShippingThreshold: z.string(),
  maxDeliveryDate: z.string(),
  minDeliveryDate: z.string(),
  shippingFee: z.string(),
  subtotal: z.string(),
  totalAmount: z.string(),
})

const designQuoteSchema = z.object({
  designId: z.string().uuid(),
  discountAmount: z.string(),
  freeShippingThreshold: z.string(),
  hasIssues: z.boolean(),
  ingredients: z.array(ingredientSchema),
  issues: z.array(
    z.object({
      availableQuantity: z.string(),
      ingredientId: z.string().uuid(),
      name: z.string(),
      requiredQuantity: z.string(),
      status: z.enum(['INSUFFICIENT', 'UNAVAILABLE']),
      unit: z.string(),
    }),
  ),
  maxDeliveryDate: z.string(),
  minDeliveryDate: z.string(),
  name: z.string(),
  price: z.string(),
  shippingFee: z.string(),
  subtotal: z.string(),
  totalAmount: z.string(),
  versionId: z.string().uuid(),
})

export const paginationMetaSchema = z.object({
  hasNextPage: z.boolean(),
  hasPreviousPage: z.boolean(),
  limit: z.number().int(),
  page: z.number().int(),
  totalItems: z.number().int(),
  totalPages: z.number().int(),
})

const stockIssueSchema = z.object({
  availableQuantity: z.number().int().nonnegative(),
  maxQuantity: z.number().int().nonnegative(),
  name: z.string(),
  productId: z.string(),
  requestedQuantity: z.number().int().positive(),
  status: z.enum(['INSUFFICIENT_STOCK', 'OUT_OF_STOCK', 'UNAVAILABLE']),
})

const stockIssuesDetailsSchema = z.object({ items: z.array(stockIssueSchema) })

const orderDetailResponseSchema = apiSuccessSchema(orderDetailSchema)
const createdOrderResponseSchema = apiSuccessSchema(createdOrderSchema)
const paymentLinkResponseSchema = apiSuccessSchema(paymentLinkSchema)
const paymentConfirmationResponseSchema = apiSuccessSchema(paymentConfirmationSchema)
const checkoutQuoteResponseSchema = apiSuccessSchema(checkoutQuoteSchema)
const designQuoteResponseSchema = apiSuccessSchema(designQuoteSchema)
const orderListResponseSchema = apiSuccessSchema(z.array(orderSummarySchema)).extend({ meta: paginationMetaSchema })

const ordersPath = '/api/v1/orders'

/** Lấy danh sách nguyên liệu thiếu từ `details` của lỗi 409 `INSUFFICIENT_INGREDIENTS`; sai cấu trúc thì trả mảng rỗng. */
export function parseIngredientIssues(details: unknown): IngredientIssue[] {
  const parsed = z.object({ issues: designQuoteSchema.shape.issues }).safeParse(details)
  return parsed.success ? parsed.data.issues : []
}

/** Lấy danh sách dòng thiếu hàng từ `details` của lỗi 409 `INSUFFICIENT_STOCK`; không đúng cấu trúc thì trả mảng rỗng. */
export function parseStockIssues(details: unknown): StockIssue[] {
  const parsed = stockIssuesDetailsSchema.safeParse(details)
  return parsed.success ? parsed.data.items : []
}

export function createOrderService(client: AxiosInstance) {
  async function run<T>(request: () => Promise<{ data: unknown }>, parse: (data: unknown) => T): Promise<T> {
    try {
      return parse((await request()).data)
    } catch (error) {
      throw normalizeApiError(error)
    }
  }

  const parseDetail = (data: unknown): OrderDetail => orderDetailResponseSchema.parse(data).data
  const parseCreated = (data: unknown): CreatedOrder => createdOrderResponseSchema.parse(data).data

  return {
    cancel: (orderId: string, reason?: string) =>
      run(
        () => client.post(`${ordersPath}/${encodeURIComponent(orderId)}/cancel`, reason ? { reason } : {}),
        parseDetail,
      ),

    /** Gửi nguyên các tham số `vnp_*` trang Return nhận từ VNPay để BE kiểm tra chữ ký và xác nhận kết quả. */
    confirmVnpayReturn: (params: Record<string, string>) =>
      run(
        () => client.post('/api/v1/payments/vnpay/confirm', { params }),
        (data): PaymentConfirmation => paymentConfirmationResponseSchema.parse(data).data,
      ),

    create: (payload: CreateOrderPayload) => run(() => client.post(ordersPath, payload), parseCreated),

    createFromDesign: (payload: CreateDesignOrderPayload) =>
      run(() => client.post(`${ordersPath}/from-design`, payload), parseCreated),

    /** Tạo (hoặc tạo lại) đường dẫn thanh toán VNPay cho đơn còn hạn. */
    pay: (orderId: string) =>
      run(
        () => client.post(`${ordersPath}/${encodeURIComponent(orderId)}/pay`),
        (data): PaymentLink => paymentLinkResponseSchema.parse(data).data,
      ),

    getDesignQuote: (designId: string, versionId: string) =>
      run(
        () => client.get(`${ordersPath}/design-quote`, { params: { designId, versionId } }),
        (data): DesignQuote => designQuoteResponseSchema.parse(data).data,
      ),

    get: (orderId: string) => run(() => client.get(`${ordersPath}/${encodeURIComponent(orderId)}`), parseDetail),

    getQuote: () =>
      run(
        () => client.get(`${ordersPath}/quote`),
        (data): CheckoutQuote => checkoutQuoteResponseSchema.parse(data).data,
      ),

    list: (page: number, limit = 10) =>
      run(
        () => client.get(ordersPath, { params: { limit, page } }),
        (data): OrderListResult => {
          const parsed = orderListResponseSchema.parse(data)
          return { meta: parsed.meta, orders: parsed.data }
        },
      ),
  }
}

export const orderService = createOrderService(apiClient)
