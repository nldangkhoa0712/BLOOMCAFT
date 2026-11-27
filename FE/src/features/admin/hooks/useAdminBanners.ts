import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { adminBannerService } from '@/features/admin/api/adminBannerService'
import { adminKeys } from '@/features/admin/hooks/adminKeys'
import { bannerKeys } from '@/features/banners/hooks/bannerKeys'
import type { CreateBannerPayload, UpdateBannerPayload } from '@/features/banners/types/banner'

export function useAdminBannersQuery() {
  return useQuery({
    queryFn: () => adminBannerService.listBanners(),
    queryKey: adminKeys.banners(),
  })
}

/** Sau mỗi thay đổi của admin, làm mới cả danh sách admin lẫn banner công khai trên trang chủ. */
function useInvalidateBanners() {
  const queryClient = useQueryClient()

  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: adminKeys.banners() }),
      queryClient.invalidateQueries({ queryKey: bannerKeys.all }),
    ])
}

export function useCreateBannerMutation() {
  const invalidate = useInvalidateBanners()

  return useMutation({
    mutationFn: (payload: CreateBannerPayload) => adminBannerService.createBanner(payload),
    onSuccess: invalidate,
  })
}

export function useUpdateBannerMutation() {
  const invalidate = useInvalidateBanners()

  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: UpdateBannerPayload }) =>
      adminBannerService.updateBanner(id, payload),
    onSuccess: invalidate,
  })
}

export function useReplaceBannerImageMutation() {
  const invalidate = useInvalidateBanners()

  return useMutation({
    mutationFn: ({ file, id }: { file: File; id: string }) => adminBannerService.replaceImage(id, file),
    onSuccess: invalidate,
  })
}

export function useReorderBannersMutation() {
  const invalidate = useInvalidateBanners()

  return useMutation({
    mutationFn: (bannerIds: string[]) => adminBannerService.reorderBanners(bannerIds),
    onSuccess: invalidate,
  })
}

export function useDeleteBannerMutation() {
  const invalidate = useInvalidateBanners()

  return useMutation({
    mutationFn: (id: string) => adminBannerService.deleteBanner(id),
    onSuccess: invalidate,
  })
}
