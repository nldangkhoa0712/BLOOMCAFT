/** Banner hiển thị công khai trên trang chủ. */
export interface Banner {
  id: string
  imageUrl: string
  subtitle: string | null
  title: string
}

/** Banner trong khu quản trị, kèm trạng thái và thứ tự. */
export interface AdminBanner extends Banner {
  createdAt: string
  isActive: boolean
  sortOrder: number
  updatedAt: string
}

export interface CreateBannerPayload {
  file: File
  isActive: boolean
  subtitle: string
  title: string
}

export interface UpdateBannerPayload {
  isActive?: boolean
  subtitle?: string | null
  title?: string
}
