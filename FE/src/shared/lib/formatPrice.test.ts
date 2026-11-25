import { describe, expect, it } from 'vitest'

import { formatVnd } from '@/shared/lib/formatPrice'

describe('formatVnd', () => {
  it('định dạng decimal string thành VND', () => {
    expect(formatVnd('350000.00').replace(/\s/g, ' ')).toBe('350.000 ₫')
  })

  it('giữ nguyên chuỗi khi không phải số', () => {
    expect(formatVnd('abc')).toBe('abc')
  })
})
