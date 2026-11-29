import type { AxiosInstance } from 'axios'
import { z } from 'zod'

import type { CreateDesignPayload, DesignDetail, DesignListResult } from '@/features/designer/types/design'
import { apiClient } from '@/shared/api/client'
import { apiSuccessSchema } from '@/shared/api/contracts'
import { normalizeApiError } from '@/shared/api/errors'

/** Tạo hoặc tạo lại gọi AI hai bước (tối đa 45 giây phía BE), dài hơn timeout mặc định 15 giây của apiClient. */
export const DESIGN_GENERATION_TIMEOUT_MS = 60_000

const versionItemSchema = z.object({
  active: z.boolean(),
  availableQty: z.string(),
  code: z.string(),
  color: z.string().nullable(),
  enough: z.boolean(),
  ingredientId: z.string().uuid(),
  ingredientType: z.enum(['FLOWER', 'WRAPPING', 'ACCESSORY']),
  name: z.string(),
  quantity: z.string(),
  unit: z.string(),
  unitCostSnapshot: z.string(),
})

const versionSchema = z.object({
  canSelect: z.boolean(),
  createdAt: z.string(),
  estimatedPrice: z.string(),
  explanation: z.string().nullable(),
  id: z.string().uuid(),
  items: z.array(versionItemSchema),
  /** Đơn hàng còn hiệu lực đã đặt mua phương án này (chưa huỷ), nếu có. */
  order: z.object({ id: z.string().uuid(), orderNumber: z.string() }).nullable().default(null),
  overBudget: z.boolean(),
  previewUrl: z.string().nullable(),
  recipeName: z.string().nullable(),
  status: z.enum(['PROPOSED', 'SELECTED', 'REJECTED']),
  stockWarning: z.boolean(),
  versionNumber: z.number().int().positive(),
})

const designStatusSchema = z.enum(['DRAFT', 'GENERATED', 'CONFIRMED'])

const designDetailSchema = z.object({
  budget: z.string().nullable(),
  canRegenerate: z.boolean(),
  createdAt: z.string(),
  id: z.string().uuid(),
  occasion: z.string().nullable(),
  originalPrompt: z.string(),
  preferredColors: z.array(z.string()).catch([]),
  recipientType: z.string().nullable(),
  status: designStatusSchema,
  style: z.string().nullable(),
  updatedAt: z.string(),
  versions: z.array(versionSchema),
})

const designSummarySchema = z.object({
  budget: z.string().nullable(),
  createdAt: z.string(),
  id: z.string().uuid(),
  occasion: z.string().nullable(),
  originalPrompt: z.string(),
  selectedPrice: z.string().nullable(),
  status: designStatusSchema,
  versionCount: z.number().int().nonnegative(),
})

const paginationMetaSchema = z.object({
  hasNextPage: z.boolean(),
  hasPreviousPage: z.boolean(),
  limit: z.number().int(),
  page: z.number().int(),
  totalItems: z.number().int(),
  totalPages: z.number().int(),
})

const detailResponseSchema = apiSuccessSchema(designDetailSchema)
const listResponseSchema = apiSuccessSchema(z.array(designSummarySchema)).extend({ meta: paginationMetaSchema })

const designsPath = '/api/v1/designs'

export function createDesignService(client: AxiosInstance) {
  async function run<T>(request: () => Promise<{ data: unknown }>, parse: (data: unknown) => T): Promise<T> {
    try {
      return parse((await request()).data)
    } catch (error) {
      throw normalizeApiError(error)
    }
  }

  const parseDetail = (data: unknown): DesignDetail => detailResponseSchema.parse(data).data
  const designPath = (designId: string) => `${designsPath}/${encodeURIComponent(designId)}`

  return {
    create: (payload: CreateDesignPayload) =>
      run(() => client.post(designsPath, payload, { timeout: DESIGN_GENERATION_TIMEOUT_MS }), parseDetail),

    get: (designId: string) => run(() => client.get(designPath(designId)), parseDetail),

    list: (page: number, limit = 10) =>
      run(
        () => client.get(designsPath, { params: { limit, page } }),
        (data): DesignListResult => {
          const parsed = listResponseSchema.parse(data)
          return { designs: parsed.data, meta: parsed.meta }
        },
      ),

    regenerate: (designId: string) =>
      run(
        () => client.post(`${designPath(designId)}/regenerate`, undefined, { timeout: DESIGN_GENERATION_TIMEOUT_MS }),
        parseDetail,
      ),

    selectVersion: (designId: string, versionId: string) =>
      run(() => client.post(`${designPath(designId)}/versions/${encodeURIComponent(versionId)}/select`), parseDetail),
  }
}

export const designService = createDesignService(apiClient)

export { designDetailSchema, designSummarySchema }
export type DesignDetailSchema = z.infer<typeof designDetailSchema>
export type DesignSummarySchema = z.infer<typeof designSummarySchema>
export type DesignVersionSchema = z.infer<typeof versionSchema>
export type DesignVersionItemSchema = z.infer<typeof versionItemSchema>
