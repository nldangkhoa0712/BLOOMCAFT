import type { AdminUserListParams, AssignableRole, UserStatus } from '@/features/admin/types/adminUser'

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

export const assignableRoleValues: AssignableRole[] = ['FLORIST', 'ADMIN']

/** Các vai trò cấp thêm hiện có của người dùng (bỏ CUSTOMER, luôn được giữ). */
export function currentAssignableRoles(roles: readonly string[]): AssignableRole[] {
  return assignableRoleValues.filter((role) => roles.includes(role))
}

/** Hai tập vai trò có giống nhau không, không phụ thuộc thứ tự. */
export function sameRoles(a: readonly AssignableRole[], b: readonly AssignableRole[]): boolean {
  return a.length === b.length && a.every((role) => b.includes(role))
}

/** Mô tả hệ quả để người sửa vai trò biết trước khi xác nhận. */
export function roleChangeSummary(current: readonly AssignableRole[], next: readonly AssignableRole[]): string {
  const added = next.filter((role) => !current.includes(role)).map(roleLabel)
  const removed = current.filter((role) => !next.includes(role)).map(roleLabel)
  const parts: string[] = []
  if (added.length > 0) parts.push(`Cấp thêm: ${added.join(', ')}.`)
  if (removed.length > 0) {
    parts.push(`Gỡ: ${removed.join(', ')}. Người dùng sẽ bị đăng xuất khỏi mọi thiết bị để quyền cũ không còn hiệu lực.`)
  }
  return parts.join(' ')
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
