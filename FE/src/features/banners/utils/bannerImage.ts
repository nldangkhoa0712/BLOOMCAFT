const CLOUDINARY_UPLOAD_SEGMENT = '/image/upload/'

/**
 * Thêm transformation `f_auto,q_auto` (định dạng và chất lượng tự chọn) và giới hạn chiều rộng
 * cho URL Cloudinary. URL không thuộc Cloudinary hoặc đã có transformation được giữ nguyên.
 */
export function optimizeBannerImage(url: string, width = 1600): string {
  const index = url.indexOf(CLOUDINARY_UPLOAD_SEGMENT)
  if (index === -1) return url

  const head = url.slice(0, index + CLOUDINARY_UPLOAD_SEGMENT.length)
  const tail = url.slice(index + CLOUDINARY_UPLOAD_SEGMENT.length)

  // Transformation đã có nằm ngay sau `/upload/` và không bắt đầu bằng phiên bản `v123/`.
  const firstSegment = tail.split('/')[0] ?? ''
  if (!/^v\d+$/.test(firstSegment) && tail.includes('/')) return url

  return `${head}f_auto,q_auto,c_limit,w_${width}/${tail}`
}
