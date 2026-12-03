import type { PaginationMeta } from '@/features/catalog/types/catalog'
import type {
  AssignmentSchema,
  FloristSchema,
  JourneyDetailSchema,
  JourneySummarySchema,
} from '@/features/fulfillment/api/journeyService'

export type StepCode = 'ARRANGING' | 'HANDOVER' | 'PREPARING' | 'QC' | 'READY'
export type StepStatus = 'COMPLETED' | 'IN_PROGRESS' | 'PENDING' | 'REWORK_REQUIRED'
export type JourneyStatus = 'CANCELLED' | 'COMPLETED' | 'IN_PROGRESS' | 'NOT_STARTED' | 'QC_PENDING' | 'READY'

export type JourneySummary = JourneySummarySchema
export type JourneyDetail = JourneyDetailSchema
export type JourneyStepDetail = JourneyDetailSchema['steps'][number]
export type Florist = FloristSchema
export type AssignmentHistoryEntry = AssignmentSchema
export type ItemType = 'CUSTOM' | 'STANDARD'
/** Nhóm công việc trên bảng của florist. */
export type WorkGroup = 'DOING' | 'DONE' | 'NEW'

export interface JourneyListResult {
  journeys: JourneySummary[]
  meta: PaginationMeta
}

export interface JourneyListParams {
  assigned?: boolean | undefined
  floristId?: string | undefined
  group?: WorkGroup | undefined
  itemType?: ItemType | undefined
  limit?: number | undefined
  /** Chỉ hành trình còn đang làm (chưa bắt đầu, đang làm, chờ kiểm tra). */
  open?: boolean | undefined
  page?: number | undefined
  search?: string | undefined
  status?: JourneyStatus | undefined
}

export interface AssignPayload {
  floristId: string
  note?: string
}

export interface QcPayload {
  remarks?: string
  result: 'APPROVED' | 'REJECTED'
}

export interface AddPhotoPayload {
  caption?: string
  file: File
  isPublic: boolean
}

/** Hành vi người dùng có thể thực hiện trên một bước (đã lọc theo vai trò và trạng thái). */
export type StepAction = { kind: 'complete'; step: StepCode } | { kind: 'qc' } | { kind: 'start'; step: StepCode }
