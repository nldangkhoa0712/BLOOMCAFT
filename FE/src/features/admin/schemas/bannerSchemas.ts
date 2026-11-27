import { z } from '@/shared/forms/schema'

export const MAX_ACTIVE_BANNERS = 5

export const bannerFormSchema = z.object({
  isActive: z.boolean(),
  subtitle: z.string().trim().max(300, 'Phụ đề tối đa 300 ký tự'),
  title: z.string().trim().min(1, 'Nhập tiêu đề banner').max(150, 'Tiêu đề tối đa 150 ký tự'),
})

export type BannerFormValues = z.infer<typeof bannerFormSchema>
