export const MAX_PHOTO_BYTES = 5 * 1024 * 1024
export const ALLOWED_PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp']

/** Lỗi kiểm tra ảnh phía trình duyệt để báo ngay; BE vẫn kiểm tra lại. */
export function validatePhotoFile(file: Pick<File, 'size' | 'type'>): string | null {
  if (!ALLOWED_PHOTO_TYPES.includes(file.type)) return 'Chỉ chấp nhận ảnh JPG, PNG hoặc WebP'
  if (file.size > MAX_PHOTO_BYTES) return 'Ảnh vượt quá dung lượng tối đa 5MB'
  return null
}
