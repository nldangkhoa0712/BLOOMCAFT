import { describe, expect, it } from 'vitest'

import {
  colorFillClass,
  designErrorMessage,
  extractDesignId,
  formatQuantity,
} from '@/features/designer/utils/designHelpers'

describe('formatQuantity', () => {
  it('bỏ số 0 thừa phía sau', () => {
    expect(formatQuantity('3.000')).toBe('3')
    expect(formatQuantity('2.500')).toBe('2,5')
  })
})

describe('extractDesignId', () => {
  it('lấy designId khi có và là chuỗi', () => {
    expect(extractDesignId({ designId: 'abc' })).toBe('abc')
  })

  it('trả null với dữ liệu không đúng cấu trúc', () => {
    expect(extractDesignId(undefined)).toBeNull()
    expect(extractDesignId({ designId: 5 })).toBeNull()
    expect(extractDesignId('x')).toBeNull()
  })
})

describe('designErrorMessage', () => {
  it('dùng thông điệp riêng cho lỗi AI và không có phương án', () => {
    expect(designErrorMessage('AI_TIMEOUT', 'x')).toContain('quá lâu')
    expect(designErrorMessage('NO_VALID_PROPOSAL', 'x')).toContain('ngân sách')
  })

  it('mã lạ dùng lại thông điệp của BE', () => {
    expect(designErrorMessage('SOMETHING_ELSE', 'Thông điệp BE')).toBe('Thông điệp BE')
  })
})

describe('colorFillClass', () => {
  it('ánh xạ tên màu sang token của design system', () => {
    expect(colorFillClass('Đỏ')).toBe('fill-primary-main')
    expect(colorFillClass('vàng')).toBe('fill-accent-peach')
    expect(colorFillClass('tím')).toBe('fill-accent-lavender')
    expect(colorFillClass('xanh lá')).toBe('fill-accent-sage')
    expect(colorFillClass('trắng')).toBe('fill-surface-card')
  })

  it('màu lạ hoặc rỗng dùng màu hồng nhạt mặc định', () => {
    expect(colorFillClass(null)).toBe('fill-primary-soft')
    expect(colorFillClass('hồng')).toBe('fill-primary-soft')
  })
})
