import type { AxiosInstance } from 'axios'
import { z } from 'zod'

import type {
  AddPhotoPayload,
  AssignPayload,
  JourneyDetail,
  JourneyListParams,
  JourneyListResult,
  QcPayload,
  StepCode,
} from '@/features/fulfillment/types/journey'
import { paginationMetaSchema } from '@/features/orders/api/orderService'
import { apiClient } from '@/shared/api/client'
import { apiSuccessSchema } from '@/shared/api/contracts'
import { normalizeApiError } from '@/shared/api/errors'

export const stepCodeSchema = z.enum(['PREPARING', 'ARRANGING', 'QC', 'READY', 'HANDOVER'])
export const stepStatusSchema = z.enum(['PENDING', 'IN_PROGRESS', 'COMPLETED', 'REWORK_REQUIRED'])
export const journeyStatusSchema = z.enum(['NOT_STARTED', 'IN_PROGRESS', 'QC_PENDING', 'READY', 'COMPLETED', 'CANCELLED'])

const stepStateSchema = z.object({ code: stepCodeSchema, status: stepStatusSchema })
export const itemTypeSchema = z.enum(['STANDARD', 'CUSTOM'])

const journeySummarySchema = z.object({
  createdAt: z.string(),
  currentStep: stepCodeSchema.nullable(),
  deliveryDate: z.string(),
  floristId: z.string().uuid().nullable(),
  floristName: z.string().nullable(),
  id: z.string().uuid(),
  itemName: z.string(),
  itemType: itemTypeSchema,
  orderId: z.string().uuid(),
  orderNumber: z.string(),
  status: journeyStatusSchema,
  steps: z.array(stepStateSchema),
  unitNumber: z.number().int().positive(),
  updatedAt: z.string(),
})

const photoSchema = z.object({
  caption: z.string().nullable(),
  createdAt: z.string(),
  id: z.string().uuid(),
  isPublic: z.boolean(),
  secureUrl: z.string(),
})

/** Công thức florist làm theo, đọc từ bản chụp lúc đặt; null với sản phẩm có sẵn. */
const recipeSchema = z.object({
  ingredients: z.array(
    z.object({
      code: z.string().nullable(),
      ingredientId: z.string().nullable(),
      name: z.string(),
      quantity: z.string(),
      unit: z.string(),
    }),
  ),
  instructions: z.string().nullable(),
  name: z.string().nullable(),
})

const journeyDetailSchema = z.object({
  completedAt: z.string().nullable(),
  createdAt: z.string(),
  currentStep: stepCodeSchema.nullable(),
  deliveryDate: z.string(),
  deliveryNote: z.string().nullable(),
  floristId: z.string().uuid().nullable(),
  floristName: z.string().nullable(),
  id: z.string().uuid(),
  itemName: z.string(),
  itemType: itemTypeSchema,
  orderId: z.string().uuid(),
  orderNumber: z.string(),
  qualityChecks: z.array(
    z.object({
      attemptNumber: z.number().int().positive(),
      checkedAt: z.string(),
      id: z.string().uuid(),
      remarks: z.string().nullable(),
      result: z.enum(['APPROVED', 'REJECTED']),
      reviewerName: z.string(),
    }),
  ),
  recipe: recipeSchema.nullable(),
  recipientName: z.string(),
  startedAt: z.string().nullable(),
  status: journeyStatusSchema,
  steps: z.array(
    z.object({
      code: stepCodeSchema,
      completedAt: z.string().nullable(),
      id: z.string().uuid(),
      note: z.string().nullable(),
      photos: z.array(photoSchema),
      startedAt: z.string().nullable(),
      status: stepStatusSchema,
      updatedByName: z.string().nullable(),
    }),
  ),
  unitNumber: z.number().int().positive(),
  updatedAt: z.string(),
})

const floristSchema = z.object({
  activeJourneys: z.number().int().nonnegative(),
  email: z.string(),
  fullName: z.string(),
  id: z.string().uuid(),
})

const assignmentSchema = z.object({
  assignedAt: z.string(),
  assignedById: z.string().uuid().nullable(),
  assignedByName: z.string().nullable(),
  floristId: z.string().uuid(),
  floristName: z.string(),
  id: z.string().uuid(),
  note: z.string().nullable(),
  unassignedAt: z.string().nullable(),
})

const listResponseSchema = apiSuccessSchema(z.array(journeySummarySchema)).extend({ meta: paginationMetaSchema })
const detailResponseSchema = apiSuccessSchema(journeyDetailSchema)
const floristsResponseSchema = apiSuccessSchema(z.array(floristSchema))
const assignmentsResponseSchema = apiSuccessSchema(z.array(assignmentSchema))

export type JourneyScope = 'admin' | 'florist'

const basePaths: Record<JourneyScope, string> = {
  admin: '/api/v1/admin/journeys',
  florist: '/api/v1/florist/journeys',
}

/** Dùng chung cho admin và florist: cùng hình dạng dữ liệu, khác đường dẫn và quyền (BE kiểm tra). */
export function createJourneyService(client: AxiosInstance, scope: JourneyScope) {
  const base = basePaths[scope]

  async function run<T>(request: () => Promise<{ data: unknown }>, parse: (data: unknown) => T): Promise<T> {
    try {
      return parse((await request()).data)
    } catch (error) {
      throw normalizeApiError(error)
    }
  }

  const parseDetail = (data: unknown): JourneyDetail => detailResponseSchema.parse(data).data
  const journeyPath = (journeyId: string) => `${base}/${encodeURIComponent(journeyId)}`

  return {
    addPhoto: (journeyId: string, step: StepCode, payload: AddPhotoPayload) =>
      run(() => {
        const body = new FormData()
        body.append('image', payload.file)
        if (payload.caption) body.append('caption', payload.caption)
        body.append('isPublic', String(payload.isPublic))
        return client.post(`${journeyPath(journeyId)}/steps/${step}/photos`, body)
      }, parseDetail),

    assign: (journeyId: string, payload: AssignPayload) =>
      run(() => client.post(`${journeyPath(journeyId)}/assign`, payload), parseDetail),

    /** Lịch sử phân công (chỉ admin; florist không có đường dẫn này). */
    assignments: (journeyId: string) =>
      run(
        () => client.get(`${journeyPath(journeyId)}/assignments`),
        (data) => assignmentsResponseSchema.parse(data).data,
      ),

    completeStep: (journeyId: string, step: StepCode, note?: string) =>
      run(() => client.post(`${journeyPath(journeyId)}/steps/${step}/complete`, note ? { note } : {}), parseDetail),

    deletePhoto: (journeyId: string, photoId: string) =>
      run(() => client.delete(`${journeyPath(journeyId)}/photos/${encodeURIComponent(photoId)}`), parseDetail),

    setPhotoPublic: (journeyId: string, photoId: string, isPublic: boolean) =>
      run(() => client.patch(`${journeyPath(journeyId)}/photos/${encodeURIComponent(photoId)}`, { isPublic }), parseDetail),

    florists: () =>
      run(
        () => client.get(`${base}/florists`),
        (data) => floristsResponseSchema.parse(data).data,
      ),

    get: (journeyId: string) => run(() => client.get(journeyPath(journeyId)), parseDetail),

    list: (params: JourneyListParams = {}) =>
      run(
        () => client.get(base, { params }),
        (data): JourneyListResult => {
          const parsed = listResponseSchema.parse(data)
          return { journeys: parsed.data, meta: parsed.meta }
        },
      ),

    review: (journeyId: string, payload: QcPayload) =>
      run(() => client.post(`${journeyPath(journeyId)}/qc`, payload), parseDetail),

    startStep: (journeyId: string, step: StepCode, note?: string) =>
      run(() => client.post(`${journeyPath(journeyId)}/steps/${step}/start`, note ? { note } : {}), parseDetail),

    unassign: (journeyId: string) => run(() => client.post(`${journeyPath(journeyId)}/unassign`), parseDetail),
  }
}

export const adminJourneyService = createJourneyService(apiClient, 'admin')
export const floristJourneyService = createJourneyService(apiClient, 'florist')

export type JourneyService = ReturnType<typeof createJourneyService>
export type JourneyDetailSchema = z.infer<typeof journeyDetailSchema>
export type JourneySummarySchema = z.infer<typeof journeySummarySchema>
export type FloristSchema = z.infer<typeof floristSchema>
export type AssignmentSchema = z.infer<typeof assignmentSchema>
export type RecipeSchema = z.infer<typeof recipeSchema>
