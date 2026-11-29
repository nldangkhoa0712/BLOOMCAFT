import type { AxiosInstance } from 'axios'
import { z } from 'zod'

import { transactionTypeSchema } from '@/features/admin/api/adminStockService'
import type {
  AdjustPayload,
  CreateIngredientPayload,
  Ingredient,
  IngredientLedgerResult,
  IngredientListParams,
  IngredientListResult,
  ReceivePayload,
  UpdateIngredientPayload,
} from '@/features/admin/types/adminInventory'
import { paginationMetaSchema } from '@/features/orders/api/orderService'
import { apiClient } from '@/shared/api/client'
import { apiSuccessSchema } from '@/shared/api/contracts'
import { normalizeApiError } from '@/shared/api/errors'

const ingredientSchema = z.object({
  availableQty: z.string(),
  code: z.string(),
  color: z.string().nullable(),
  createdAt: z.string(),
  id: z.string().uuid(),
  ingredientType: z.enum(['ACCESSORY', 'FLOWER', 'WRAPPING']),
  isActive: z.boolean(),
  name: z.string(),
  onHandQty: z.string(),
  reservedQty: z.string(),
  unit: z.string(),
  unitCost: z.string(),
  updatedAt: z.string(),
})

const ledgerEntrySchema = z.object({
  createdAt: z.string(),
  createdByName: z.string().nullable(),
  id: z.string(),
  note: z.string().nullable(),
  quantityDelta: z.string(),
  transactionType: transactionTypeSchema,
  unitCostSnapshot: z.string().nullable(),
})

const ingredientResponseSchema = apiSuccessSchema(ingredientSchema)
const listResponseSchema = apiSuccessSchema(z.array(ingredientSchema)).extend({ meta: paginationMetaSchema })
const ledgerResponseSchema = apiSuccessSchema(z.array(ledgerEntrySchema)).extend({ meta: paginationMetaSchema })

const ingredientsPath = '/api/v1/admin/inventory/ingredients'

export function createAdminIngredientService(client: AxiosInstance) {
  async function run<T>(request: () => Promise<{ data: unknown }>, parse: (data: unknown) => T): Promise<T> {
    try {
      return parse((await request()).data)
    } catch (error) {
      throw normalizeApiError(error)
    }
  }

  const parseIngredient = (data: unknown): Ingredient => ingredientResponseSchema.parse(data).data
  const itemPath = (ingredientId: string) => `${ingredientsPath}/${encodeURIComponent(ingredientId)}`

  return {
    adjust: (ingredientId: string, payload: AdjustPayload) =>
      run(() => client.post(`${itemPath(ingredientId)}/adjust`, payload), parseIngredient),

    create: (payload: CreateIngredientPayload) => run(() => client.post(ingredientsPath, payload), parseIngredient),

    get: (ingredientId: string) => run(() => client.get(itemPath(ingredientId)), parseIngredient),

    ledger: (ingredientId: string, page: number, limit = 20) =>
      run(
        () => client.get(`${itemPath(ingredientId)}/transactions`, { params: { limit, page } }),
        (data): IngredientLedgerResult => {
          const parsed = ledgerResponseSchema.parse(data)
          return { entries: parsed.data, meta: parsed.meta }
        },
      ),

    list: (params: IngredientListParams = {}) =>
      run(
        () => client.get(ingredientsPath, { params }),
        (data): IngredientListResult => {
          const parsed = listResponseSchema.parse(data)
          return { items: parsed.data, meta: parsed.meta }
        },
      ),

    receive: (ingredientId: string, payload: ReceivePayload) =>
      run(() => client.post(`${itemPath(ingredientId)}/receive`, payload), parseIngredient),

    update: (ingredientId: string, payload: UpdateIngredientPayload) =>
      run(() => client.patch(itemPath(ingredientId), payload), parseIngredient),
  }
}

export const adminIngredientService = createAdminIngredientService(apiClient)
