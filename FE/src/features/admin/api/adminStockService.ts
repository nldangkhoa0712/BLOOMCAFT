import type { AxiosInstance } from 'axios'
import { z } from 'zod'

import type {
  AdjustPayload,
  ReceivePayload,
  StockItem,
  StockLedgerResult,
  StockListParams,
  StockListResult,
} from '@/features/admin/types/adminInventory'
import { paginationMetaSchema } from '@/features/orders/api/orderService'
import { apiClient } from '@/shared/api/client'
import { apiSuccessSchema } from '@/shared/api/contracts'
import { normalizeApiError } from '@/shared/api/errors'

export const transactionTypeSchema = z.enum(['ADJUSTMENT', 'IN', 'OUT', 'PRODUCTION', 'WASTE'])

const stockItemSchema = z.object({
  availableQty: z.number().int().nonnegative(),
  image: z.object({ altText: z.string().nullable(), secureUrl: z.string().url() }).nullable(),
  name: z.string(),
  onHandQty: z.number().int().nonnegative(),
  productId: z.string().uuid(),
  reservedQty: z.number().int().nonnegative(),
  sku: z.string(),
  slug: z.string(),
  status: z.enum(['ACTIVE', 'DRAFT', 'INACTIVE']),
})

const ledgerEntrySchema = z.object({
  createdAt: z.string(),
  createdByName: z.string().nullable(),
  id: z.string(),
  note: z.string().nullable(),
  orderNumber: z.string().nullable(),
  quantityDelta: z.number().int(),
  referenceType: z.string().nullable(),
  transactionType: transactionTypeSchema,
})

const stockResponseSchema = apiSuccessSchema(stockItemSchema)
const stockListResponseSchema = apiSuccessSchema(z.array(stockItemSchema)).extend({ meta: paginationMetaSchema })
const ledgerResponseSchema = apiSuccessSchema(z.array(ledgerEntrySchema)).extend({ meta: paginationMetaSchema })

const stockPath = '/api/v1/admin/inventory/products'

export function createAdminStockService(client: AxiosInstance) {
  async function run<T>(request: () => Promise<{ data: unknown }>, parse: (data: unknown) => T): Promise<T> {
    try {
      return parse((await request()).data)
    } catch (error) {
      throw normalizeApiError(error)
    }
  }

  const parseStock = (data: unknown): StockItem => stockResponseSchema.parse(data).data
  const productPath = (productId: string) => `${stockPath}/${encodeURIComponent(productId)}`

  return {
    adjust: (productId: string, payload: AdjustPayload) =>
      run(() => client.post(`${productPath(productId)}/adjust`, payload), parseStock),

    get: (productId: string) => run(() => client.get(productPath(productId)), parseStock),

    ledger: (productId: string, page: number, limit = 20) =>
      run(
        () => client.get(`${productPath(productId)}/transactions`, { params: { limit, page } }),
        (data): StockLedgerResult => {
          const parsed = ledgerResponseSchema.parse(data)
          return { entries: parsed.data, meta: parsed.meta }
        },
      ),

    list: (params: StockListParams = {}) =>
      run(
        () => client.get(stockPath, { params }),
        (data): StockListResult => {
          const parsed = stockListResponseSchema.parse(data)
          return { items: parsed.data, meta: parsed.meta }
        },
      ),

    receive: (productId: string, payload: ReceivePayload) =>
      run(() => client.post(`${productPath(productId)}/receive`, payload), parseStock),
  }
}

export const adminStockService = createAdminStockService(apiClient)
