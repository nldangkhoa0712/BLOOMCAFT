import { describe, expect, it } from 'vitest'

import {
  MIN_BUDGET_VND,
  defaultDesignValues,
  designFormSchema,
  parseBudgetInput,
  toCreateDesignPayload,
} from '@/features/designer/schemas/designSchema'

const valid = { ...defaultDesignValues, prompt: 'Bó hoa tặng mẹ tông hồng nhẹ nhàng' }

describe('parseBudgetInput', () => {
  it('đọc số có dấu phân cách và ký hiệu tiền', () => {
    expect(parseBudgetInput('500000')).toBe(500000)
    expect(parseBudgetInput('500.000đ')).toBe(500000)
    expect(parseBudgetInput(' 1,200,000 ')).toBe(1200000)
  })

  it('để trống là null, ký tự lạ là NaN', () => {
    expect(parseBudgetInput('')).toBeNull()
    expect(parseBudgetInput('   ')).toBeNull()
    expect(parseBudgetInput('năm trăm')).toBeNaN()
    expect(parseBudgetInput('-5')).toBeNaN()
  })
})

describe('designFormSchema', () => {
  it('chấp nhận form chỉ có mô tả', () => {
    expect(designFormSchema.safeParse(valid).success).toBe(true)
  })

  it('yêu cầu mô tả đủ dài và không quá 1000 ký tự', () => {
    expect(designFormSchema.safeParse({ ...valid, prompt: 'ngắn' }).success).toBe(false)
    expect(designFormSchema.safeParse({ ...valid, prompt: 'a'.repeat(1001) }).success).toBe(false)
  })

  it('chặn ngân sách dưới mức tối thiểu cùng ngưỡng với BE', () => {
    expect(MIN_BUDGET_VND).toBe(65_000)
    expect(designFormSchema.safeParse({ ...valid, budget: '40000' }).success).toBe(false)
    expect(designFormSchema.safeParse({ ...valid, budget: '65000' }).success).toBe(true)
    expect(designFormSchema.safeParse({ ...valid, budget: '100000001' }).success).toBe(false)
    expect(designFormSchema.safeParse({ ...valid, budget: 'abc' }).success).toBe(false)
  })

  it('chỉ cho chọn tối đa 6 màu', () => {
    const colors = ['a', 'b', 'c', 'd', 'e', 'f', 'g']
    expect(designFormSchema.safeParse({ ...valid, colors }).success).toBe(false)
  })
})

describe('toCreateDesignPayload', () => {
  it('bỏ các ô trống và chuyển ngân sách thành số', () => {
    expect(toCreateDesignPayload({ ...valid, budget: '500.000', colors: ['Hồng'], style: 'Nhẹ nhàng' })).toEqual({
      budget: 500000,
      colors: ['Hồng'],
      prompt: 'Bó hoa tặng mẹ tông hồng nhẹ nhàng',
      style: 'Nhẹ nhàng',
    })
  })

  it('không gửi khoá nào ngoài mô tả và màu khi form trống', () => {
    expect(toCreateDesignPayload(valid)).toEqual({ colors: [], prompt: 'Bó hoa tặng mẹ tông hồng nhẹ nhàng' })
  })
})
