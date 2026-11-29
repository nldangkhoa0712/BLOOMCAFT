import type { PaginationMeta } from '@/features/catalog/types/catalog'

export type UserStatus = 'ACTIVE' | 'BLOCKED' | 'INACTIVE'

/** Vai trò admin có thể cấp hoặc gỡ. `CUSTOMER` là vai trò nền của mọi tài khoản nên luôn được giữ. */
export type AssignableRole = 'ADMIN' | 'FLORIST'

export interface AdminUserListParams {
  limit?: number | undefined
  page?: number | undefined
  search?: string | undefined
  status?: UserStatus | undefined
}

export interface AdminUserSummary {
  createdAt: string
  email: string
  fullName: string
  id: string
  lastLoginAt: string | null
  orderCount: number
  phone: string | null
  roles: string[]
  status: UserStatus
}

export interface AdminUserListResult {
  meta: PaginationMeta
  users: AdminUserSummary[]
}

export interface AdminUserAddress {
  addressLine: string
  id: string
  isDefault: boolean
  label: string | null
  province: string
  recipientName: string
  recipientPhone: string
  ward: string | null
}

export interface AdminUserDetail extends AdminUserSummary {
  /** Thao tác đang được phép, do server tính theo trạng thái hiện tại và người đang xem. */
  actions: { canLock: boolean; canUnlock: boolean }
  addresses: AdminUserAddress[]
  /** `true` khi đây là chính admin đang đăng nhập (không được tự khóa). */
  isSelf: boolean
}
