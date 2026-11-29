import { describe, expect, it } from 'vitest'

import {
  assignableRoleValues,
  currentAssignableRoles,
  roleChangeSummary,
  sameRoles,
} from '@/features/admin/utils/adminUserHelpers'

describe('vai trò có thể sửa', () => {
  it('chỉ có FLORIST và ADMIN, CUSTOMER luôn được giữ', () => {
    expect(assignableRoleValues).toEqual(['FLORIST', 'ADMIN'])
    expect(currentAssignableRoles(['CUSTOMER', 'ADMIN'])).toEqual(['ADMIN'])
    expect(currentAssignableRoles(['CUSTOMER'])).toEqual([])
  })

  it('so sánh hai tập vai trò không phụ thuộc thứ tự', () => {
    expect(sameRoles(['ADMIN', 'FLORIST'], ['FLORIST', 'ADMIN'])).toBe(true)
    expect(sameRoles(['ADMIN'], [])).toBe(false)
  })

  it('mô tả hệ quả: cấp thêm, gỡ và cảnh báo đăng xuất khi gỡ', () => {
    expect(roleChangeSummary([], ['FLORIST'])).toBe('Cấp thêm: Florist.')
    expect(roleChangeSummary(['FLORIST', 'ADMIN'], ['FLORIST'])).toContain('Gỡ: Quản trị viên')
    expect(roleChangeSummary(['FLORIST', 'ADMIN'], ['FLORIST'])).toContain('đăng xuất')
    expect(roleChangeSummary([], ['FLORIST'])).not.toContain('đăng xuất')
  })
})
