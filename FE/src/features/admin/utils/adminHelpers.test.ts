import { describe, expect, it } from 'vitest'

import {
  categoryFormSchema,
  productFormSchema,
  toCategoryPayload,
  toProductPayload,
} from '@/features/admin/schemas/adminSchemas'
import {
  mapAdminFormError,
  moveItem,
  slugify,
  validateImageFile,
} from '@/features/admin/utils/adminHelpers'
import { AppApiError } from '@/shared/api/errors'

const validProduct = {
  categoryIds: [],
  description: '',
  name: 'Bó hồng',
  price: '350000',
  sku: 'HOA-001',
  slug: 'bo-hong',
  status: 'DRAFT' as const,
}

describe('slugify', () => {
  it('bỏ dấu tiếng Việt và đổi đ thành d', () => {
    expect(slugify('Hoa Hồng Đỏ Tươi!')).toBe('hoa-hong-do-tuoi')
  })
})

describe('productFormSchema và toProductPayload', () => {
  it('chấp nhận dữ liệu hợp lệ và chuyển giá sang số, mô tả rỗng thành null', () => {
    const parsed = productFormSchema.parse(validProduct)
    const payload = toProductPayload(parsed)

    expect(payload.price).toBe(350000)
    expect(payload.description).toBeNull()
  })

  it('từ chối giá âm, giá quá 2 chữ số thập phân và slug có dấu', () => {
    expect(productFormSchema.safeParse({ ...validProduct, price: '-5' }).success).toBe(false)
    expect(productFormSchema.safeParse({ ...validProduct, price: '1.234' }).success).toBe(false)
    expect(productFormSchema.safeParse({ ...validProduct, slug: 'Bó Hồng' }).success).toBe(false)
  })

  it('từ chối SKU có ký tự đặc biệt', () => {
    expect(productFormSchema.safeParse({ ...validProduct, sku: 'HOA 001' }).success).toBe(false)
  })
})

describe('categoryFormSchema và toCategoryPayload', () => {
  it('chuyển parentId rỗng thành null', () => {
    const parsed = categoryFormSchema.parse({
      description: '',
      isActive: true,
      name: 'Hoa hồng',
      parentId: '',
      slug: 'hoa-hong',
    })

    expect(toCategoryPayload(parsed)).toEqual({
      description: null,
      isActive: true,
      name: 'Hoa hồng',
      parentId: null,
      slug: 'hoa-hong',
    })
  })
})

describe('validateImageFile', () => {
  it('từ chối định dạng không hỗ trợ và file quá 5MB', () => {
    expect(validateImageFile({ size: 10, type: 'image/gif' })).toMatch(/JPG, PNG hoặc WebP/)
    expect(validateImageFile({ size: 5 * 1024 * 1024 + 1, type: 'image/png' })).toMatch(/5MB/)
    expect(validateImageFile({ size: 1024, type: 'image/webp' })).toBeNull()
  })
})

describe('moveItem', () => {
  it('đổi chỗ phần tử và không đụng mảng gốc', () => {
    const original = ['a', 'b', 'c']

    expect(moveItem(original, 1, -1)).toEqual(['b', 'a', 'c'])
    expect(moveItem(original, 1, 1)).toEqual(['a', 'c', 'b'])
    expect(original).toEqual(['a', 'b', 'c'])
  })

  it('giữ nguyên khi di chuyển ra ngoài biên', () => {
    expect(moveItem(['a', 'b'], 0, -1)).toEqual(['a', 'b'])
    expect(moveItem(['a', 'b'], 1, 1)).toEqual(['a', 'b'])
  })
})

describe('mapAdminFormError', () => {
  it('gắn lỗi SKU trùng vào field sku', () => {
    const error = new AppApiError({ code: 'PRODUCT_SKU_EXISTS', message: 'SKU đã tồn tại', status: 409 })

    expect(mapAdminFormError(error, ['sku', 'slug'])).toEqual({
      fieldErrors: { sku: 'SKU đã tồn tại' },
    })
  })

  it('gắn lỗi validation theo path và bỏ qua path không có trong form', () => {
    const error = new AppApiError({
      code: 'VALIDATION_ERROR',
      fieldIssues: { price: 'Giá không được âm', unknown: 'x' },
      message: 'Dữ liệu yêu cầu không hợp lệ',
      status: 422,
    })

    expect(mapAdminFormError(error, ['price']).fieldErrors).toEqual({ price: 'Giá không được âm' })
  })

  it('trả formError khi không gắn được vào field nào', () => {
    const error = new AppApiError({ code: 'NETWORK_ERROR', message: 'Mất kết nối' })

    expect(mapAdminFormError(error, ['sku'])).toEqual({ fieldErrors: {}, formError: 'Mất kết nối' })
  })
})
