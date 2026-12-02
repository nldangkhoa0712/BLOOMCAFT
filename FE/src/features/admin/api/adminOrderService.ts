import type { AxiosInstance } from 'axios'
import { z } from 'zod'

import type {
  AdminOrderDetail,
  AdminOrderListParams,
  AdminOrderListResult,
  RefundOrderPayload,
  UpdateOrderDeliveryPayload,
  UpdateOrderStatusPayload,
} from '@/features/admin/types/adminOrder'
import {
  orderItemSchema,
  orderStatusSchema,
  paginationMetaSchema,
  paymentMethodSchema,
  paymentStatusSchema,
} from '@/features/orders/api/orderService'
import { apiClient } from '@/shared/api/client'
import { apiSuccessSchema } from '@/shared/api/contracts'
import { normalizeApiError } from '@/shared/api/errors'

const targetStatusSchema = z.enum(['CANCELLED', 'COMPLETED', 'CONFIRMED', 'PROCESSING', 'SHIPPING'])

const adminOrderSummarySchema = z.object({
  createdAt: z.string(),
  customerEmail: z.string(),
  deliveryDate: z.string(),
  id: z.string().uuid(),
  itemCount: z.number().int().nonnegative(),
  needsRefund: z.boolean().default(false),
  orderNumber: z.string(),
  paymentMethod: paymentMethodSchema,
  paymentStatus: paymentStatusSchema,
  recipientName: z.string(),
  recipientPhone: z.string(),
  status: orderStatusSchema,
  totalAmount: z.string(),
})

const adminOrderDetailSchema = z.object({
  canEditDelivery: z.boolean(),
  createdAt: z.string(),
  customer: z.object({ email: z.string(), fullName: z.string(), id: z.string().uuid() }),
  deliveryDate: z.string(),
  deliveryDateRange: z.object({ max: z.string(), min: z.string() }),
  deliveryNote: z.string().nullable(),
  discountAmount: z.string(),
  history: z.array(
    z.object({
      changedBy: z.object({ fullName: z.string(), id: z.string().uuid() }).nullable(),
      createdAt: z.string(),
      fromStatus: orderStatusSchema.nullable(),
      reason: z.string().nullable(),
      toStatus: orderStatusSchema,
    }),
  ),
  id: z.string().uuid(),
  items: z.array(orderItemSchema),
  needsRefund: z.boolean().default(false),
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
  transitions: z.object({ canCancel: z.boolean(), next: targetStatusSchema.nullable() }),
})

const listResponseSchema = apiSuccessSchema(z.array(adminOrderSummarySchema)).extend({ meta: paginationMetaSchema })
const detailResponseSchema = apiSuccessSchema(adminOrderDetailSchema)

const adminOrdersPath = '/api/v1/admin/orders'

export function createAdminOrderService(client: AxiosInstance) {
  async function run<T>(request: () => Promise<{ data: unknown }>, parse: (data: unknown) => T): Promise<T> {
    try {
      return parse((await request()).data)
    } catch (error) {
      throw normalizeApiError(error)
    }
  }

  const parseDetail = (data: unknown): AdminOrderDetail => detailResponseSchema.parse(data).data

  return {
    get: (orderId: string) => run(() => client.get(`${adminOrdersPath}/${encodeURIComponent(orderId)}`), parseDetail),

    list: (params: AdminOrderListParams = {}) =>
      run(
        () => client.get(adminOrdersPath, { params }),
        (data): AdminOrderListResult => {
          const parsed = listResponseSchema.parse(data)
          return { meta: parsed.meta, orders: parsed.data }
        },
      ),

    /** Xác nhận đã hoàn tiền thủ công cho đơn đã huỷ mà khách đã trả. */
    refund: (orderId: string, payload: RefundOrderPayload) =>
      run(() => client.post(`${adminOrdersPath}/${encodeURIComponent(orderId)}/refund`, payload), parseDetail),

    updateDelivery: (orderId: string, payload: UpdateOrderDeliveryPayload) =>
      run(() => client.patch(`${adminOrdersPath}/${encodeURIComponent(orderId)}/delivery`, payload), parseDetail),

    updateStatus: (orderId: string, payload: UpdateOrderStatusPayload) =>
      run(() => client.patch(`${adminOrdersPath}/${encodeURIComponent(orderId)}/status`, payload), parseDetail),
  }
}

export const adminOrderService = createAdminOrderService(apiClient)
