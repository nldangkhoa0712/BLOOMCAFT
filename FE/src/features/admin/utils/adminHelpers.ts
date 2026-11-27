import type { ProductStatus } from '@/features/admin/types/admin'
import type { AppApiError } from '@/shared/api/errors'

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024
export const MAX_PRODUCT_IMAGES = 8
export const ACCEPTED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const

export const productStatusLabels: Record<ProductStatus, string> = {
  ACTIVE: 'Đang bán',
  DRAFT: 'Nháp',
  INACTIVE: 'Đã ẩn',
}

/** Tạo slug ASCII từ tên tiếng Việt, khớp thuật toán ở backend. */
export function slugify(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

/** Trả thông báo lỗi tiếng Việt nếu file không hợp lệ, `null` nếu hợp lệ. */
export function validateImageFile(file: { size: number; type: string }): string | null {
  if (!(ACCEPTED_IMAGE_TYPES as readonly string[]).includes(file.type)) {
    return 'Chỉ chấp nhận ảnh JPG, PNG hoặc WebP.'
  }
  if (file.size > MAX_IMAGE_BYTES) return 'Ảnh vượt quá dung lượng tối đa 5MB.'
  return null
}

/** Đổi vị trí phần tử `index` sang `index + offset`; trả mảng mới, giữ nguyên nếu ra ngoài biên. */
export function moveItem<T>(items: readonly T[], index: number, offset: -1 | 1): T[] {
  const target = index + offset
  if (index < 0 || index >= items.length || target < 0 || target >= items.length) return [...items]

  const next = [...items]
  const [moved] = next.splice(index, 1)
  next.splice(target, 0, moved as T)
  return next
}

const fieldErrorByCode: Record<string, string> = {
  CATEGORY_SLUG_EXISTS: 'slug',
  PRODUCT_SKU_EXISTS: 'sku',
  PRODUCT_SLUG_EXISTS: 'slug',
}

/** Gắn lỗi từ API vào đúng field của form; lỗi không gắn được trả về `formError`. */
export function mapAdminFormError(
  error: AppApiError,
  fields: readonly string[],
): { fieldErrors: Record<string, string>; formError?: string } {
  const fieldErrors: Record<string, string> = {}

  const codeField = fieldErrorByCode[error.code]
  if (codeField && fields.includes(codeField)) fieldErrors[codeField] = error.message

  for (const [path, message] of Object.entries(error.fieldIssues ?? {})) {
    if (fields.includes(path)) fieldErrors[path] = message
  }

  if (Object.keys(fieldErrors).length > 0) return { fieldErrors }
  return { fieldErrors, formError: error.message }
}
