import type {
  DesignDetailSchema,
  DesignSummarySchema,
  DesignVersionItemSchema,
  DesignVersionSchema,
} from '@/features/designer/api/designService'
import type { PaginationMeta } from '@/features/catalog/types/catalog'

export type DesignStatus = 'CONFIRMED' | 'DRAFT' | 'GENERATED'
export type VersionStatus = 'PROPOSED' | 'REJECTED' | 'SELECTED'

export type DesignDetail = DesignDetailSchema
export type DesignSummary = DesignSummarySchema
export type DesignVersion = DesignVersionSchema
export type DesignVersionItem = DesignVersionItemSchema

export interface DesignListResult {
  designs: DesignSummary[]
  meta: PaginationMeta
}

/** Nội dung gửi lên BE. Ô không điền thì không có khoá. */
export interface CreateDesignPayload {
  budget?: number
  colors: string[]
  occasion?: string
  prompt: string
  recipientType?: string
  style?: string
}
