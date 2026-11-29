import { describe, expect, it } from 'vitest'

import { formatAddressLine } from '@/features/addresses/utils/formatAddress'

describe('formatAddressLine', () => {
  it('ghép đủ ba phần', () => {
    expect(formatAddressLine({ addressLine: '12 Nguyễn Huệ', province: 'TP. Hồ Chí Minh', ward: 'Bến Nghé' })).toBe(
      '12 Nguyễn Huệ, Bến Nghé, TP. Hồ Chí Minh',
    )
  })

  it('bỏ phường/xã khi không có', () => {
    expect(formatAddressLine({ addressLine: '12 Nguyễn Huệ', province: 'TP. Hồ Chí Minh', ward: null })).toBe(
      '12 Nguyễn Huệ, TP. Hồ Chí Minh',
    )
  })
})
