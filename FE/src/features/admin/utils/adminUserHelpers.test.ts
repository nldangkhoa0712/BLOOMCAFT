import { describe, expect, it } from 'vitest'

import {
  USERS_PAGE_SIZE,
  readUserParams,
  roleLabel,
  userStatusLabels,
  userStatusStyles,
  userStatusValues,
} from '@/features/admin/utils/adminUserHelpers'

describe('readUserParams', () => {
  it('mặc định trang 1, 20 dòng và không có bộ lọc', () => {
    expect(readUserParams(new URLSearchParams())).toEqual({
      limit: USERS_PAGE_SIZE,
      page: 1,
      search: undefined,
      status: undefined,
    })
  })

  it('đọc bộ lọc hợp lệ', () => {
    expect(readUserParams(new URLSearchParams('page=2&status=BLOCKED&search=%20an%20'))).toEqual({
      limit: USERS_PAGE_SIZE,
      page: 2,
      search: 'an',
      status: 'BLOCKED',
    })
  })

  it('bỏ qua giá trị sai thay vì làm hỏng trang', () => {
    expect(readUserParams(new URLSearchParams('page=-1&status=LA&search=%20'))).toMatchObject({
      page: 1,
      search: undefined,
      status: undefined,
    })
    expect(readUserParams(new URLSearchParams('page=1.5')).page).toBe(1)
  })
})

describe('nhãn và kiểu hiển thị', () => {
  it('mọi trạng thái đều có nhãn tiếng Việt và kiểu dùng token', () => {
    for (const status of userStatusValues) {
      expect(userStatusLabels[status]).toBeTruthy()
      for (const value of Object.values(userStatusStyles[status])) {
        expect(value).not.toMatch(/^#|rgb|hsl/i)
      }
    }
  })

  it('vai trò quen thuộc có nhãn, vai trò lạ giữ nguyên mã', () => {
    expect(roleLabel('ADMIN')).toBe('Quản trị viên')
    expect(roleLabel('CUSTOMER')).toBe('Khách hàng')
    expect(roleLabel('FLORIST')).toBe('Florist')
    expect(roleLabel('MANAGER')).toBe('MANAGER')
  })
})
