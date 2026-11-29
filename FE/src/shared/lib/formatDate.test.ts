import { describe, expect, it } from 'vitest'

import { formatDate, formatDateOnly, formatDateTime } from '@/shared/lib/formatDate'

describe('formatDate', () => {
  it('ngày thuần không bị lệch theo múi giờ', () => {
    expect(formatDateOnly('2026-12-01')).toBe('01/12/2026')
    expect(formatDateOnly('2026-01-31')).toBe('31/01/2026')
  })

  it('giữ nguyên chuỗi không đúng dạng', () => {
    expect(formatDateOnly('abc')).toBe('abc')
    expect(formatDate('abc')).toBe('abc')
    expect(formatDateTime('abc')).toBe('abc')
  })

  it('hiển thị theo giờ Việt Nam (UTC+7), kể cả khi sang ngày mới', () => {
    expect(formatDate('2026-11-29T20:00:00Z')).toBe('30/11/2026')
    expect(formatDateTime('2026-11-29T03:05:00Z')).toContain('29/11/2026')
    expect(formatDateTime('2026-11-29T03:05:00Z')).toContain('10:05')
  })
})
