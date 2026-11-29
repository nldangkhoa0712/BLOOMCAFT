import type { DesignStatus, DesignVersionItem } from '@/features/designer/types/design'

export const designStatusLabels: Record<DesignStatus, string> = {
  CONFIRMED: 'Đã chốt phương án',
  DRAFT: 'Chưa có phương án',
  GENERATED: 'Đã có phương án',
}

export const ingredientTypeLabels: Record<DesignVersionItem['ingredientType'], string> = {
  ACCESSORY: 'Phụ kiện',
  FLOWER: 'Hoa',
  WRAPPING: 'Vật liệu gói',
}

/** `3.000` -> `3`, `2.500` -> `2,5` (số lượng BE trả 3 chữ số thập phân). */
export function formatQuantity(quantity: string): string {
  const value = Number(quantity)
  if (!Number.isFinite(value)) return quantity
  return new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 3 }).format(value)
}

/** Lấy `details.designId` của lỗi sau khi thiết kế đã được lưu, để cho khách mở lại và thử lại. */
export function extractDesignId(details: unknown): string | null {
  if (typeof details !== 'object' || details === null || !('designId' in details)) return null
  return typeof details.designId === 'string' ? details.designId : null
}

/** Thông điệp thân thiện theo mã lỗi của API thiết kế. Mã lạ dùng lại thông điệp BE. */
export function designErrorMessage(code: string, fallback: string): string {
  switch (code) {
    case 'AI_NOT_CONFIGURED':
      return 'Tính năng AI Designer hiện chưa sẵn sàng. Vui lòng quay lại sau.'
    case 'AI_TIMEOUT':
      return 'AI xử lý quá lâu. Vui lòng thử lại.'
    case 'AI_UNAVAILABLE':
    case 'AI_INVALID_RESPONSE':
      return 'AI đang gặp sự cố. Vui lòng thử lại sau ít phút.'
    case 'NETWORK_ERROR':
      return 'Mất kết nối hoặc chờ quá lâu. Thiết kế có thể đã được lưu, hãy kiểm tra mục lịch sử.'
    case 'NO_VALID_PROPOSAL':
      return 'Chưa tạo được phương án phù hợp với ngân sách và nguyên liệu hiện có. Hãy thử tăng ngân sách hoặc đổi yêu cầu.'
    case 'NOT_ENOUGH_INGREDIENTS':
      return 'Hiện kho chưa đủ nguyên liệu để thiết kế bó hoa. Vui lòng thử lại sau.'
    default:
      return fallback
  }
}

/**
 * Chọn token màu theo tên màu nguyên liệu để vẽ hình minh họa. Chỉ dùng token của design system,
 * nên đây là màu gần đúng theo tông, không phải màu thật của hoa.
 */
export function colorFillClass(color: string | null): string {
  const name = (color ?? '').trim().toLowerCase()
  if (/đỏ|đậm|đô/.test(name)) return 'fill-primary-main'
  if (/cam|đào|vàng|kem|nâu/.test(name)) return 'fill-accent-peach'
  if (/tím|lavender|xanh dương|xanh lam/.test(name)) return 'fill-accent-lavender'
  if (/xanh/.test(name)) return 'fill-accent-sage'
  if (/trắng/.test(name)) return 'fill-surface-card'
  return 'fill-primary-soft'
}
