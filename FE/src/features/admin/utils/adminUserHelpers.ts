import type { AdminUserListParams, UserStatus } from '@/features/admin/types/adminUser'

export const USERS_PAGE_SIZE = 20

export const userStatusValues: UserStatus[] = ['ACTIVE', 'INACTIVE', 'BLOCKED']

export const userStatusLabels: Record<UserStatus, string> = {
  ACTIVE: 'Đang hoạt động',
  BLOCKED: 'Đã khóa',
  INACTIVE: 'Ngừng hoạt động',
}

/** Chỉ dùng token của design system; cặp nền/chữ giữ đủ độ tương phản ở cả Light và Dark Mode. */
export const userStatusStyles: Record<UserStatus, { bg: string; borderColor: string; color: string }> = {
  ACTIVE: { bg: 'accent.sage', borderColor: 'accent.sage', color: 'accent.onSage' },
  BLOCKED: { bg: 'accent.peach', borderColor: 'accent.peach', color: 'accent.onPeach' },
  INACTIVE: { bg: 'background.secondary', borderColor: 'border.default', color: 'text.muted' },
}

const roleLabels: Record<string, string> = {
  ADMIN: 'Quản trị viên',
  CUSTOMER: 'Khách hàng',
  FLORIST: 'Florist',
}

/** Vai trò lạ (thêm trong tương lai) hiển thị nguyên mã thay vì bị mất. */
export function roleLabel(code: string): string {
  return roleLabels[code] ?? code
}

/** Đọc bộ lọc từ URL; giá trị sai bị bỏ qua để URL sai không làm hỏng trang. */
export function readUserParams(searchParams: URLSearchParams): AdminUserListParams {
  const page = Number(searchParams.get('page'))
  const status = searchParams.get('status') as UserStatus | null

  return {
    limit: USERS_PAGE_SIZE,
    page: Number.isInteger(page) && page > 0 ? page : 1,
    search: searchParams.get('search')?.trim() || undefined,
    status: status && userStatusValues.includes(status) ? status : undefined,
  }
}
