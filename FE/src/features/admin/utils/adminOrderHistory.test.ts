import { describe, expect, it } from 'vitest'

import { isDeliveryEditEntry } from '@/features/admin/utils/adminOrderHelpers'

const entry = { changedBy: null, createdAt: '2026-12-01T03:00:00.000Z', reason: null }

describe('isDeliveryEditEntry', () => {
  it('nhận ra dòng sửa thông tin giao: trạng thái đầu bằng trạng thái cuối', () => {
    expect(isDeliveryEditEntry({ ...entry, fromStatus: 'CONFIRMED', toStatus: 'CONFIRMED' })).toBe(true)
  })

  it('dòng đổi trạng thái hoặc dòng tạo đơn không phải sửa thông tin giao', () => {
    expect(isDeliveryEditEntry({ ...entry, fromStatus: 'PENDING', toStatus: 'CONFIRMED' })).toBe(false)
    expect(isDeliveryEditEntry({ ...entry, fromStatus: null, toStatus: 'PENDING' })).toBe(false)
  })
})
