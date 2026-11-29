import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { useAppSelector } from '@/app/store/hooks'
import { designService } from '@/features/designer/api/designService'
import { designKeys } from '@/features/designer/hooks/designKeys'
import type { CreateDesignPayload, DesignDetail } from '@/features/designer/types/design'

function useAuthenticated(): boolean {
  return useAppSelector((state) => state.auth.status === 'authenticated')
}

export function useDesignsQuery(page: number) {
  const authenticated = useAuthenticated()
  const query = useQuery({
    enabled: authenticated,
    placeholderData: keepPreviousData,
    queryFn: () => designService.list(page),
    queryKey: designKeys.list(page),
    staleTime: 15_000,
  })

  return { ...query, data: authenticated ? query.data : undefined }
}

/** Tồn kho đổi theo thời gian nên luôn lấy mới khi mở lại trang chi tiết. */
export function useDesignQuery(designId: string) {
  const authenticated = useAuthenticated()
  const query = useQuery({
    enabled: authenticated,
    queryFn: () => designService.get(designId),
    queryKey: designKeys.detail(designId),
    refetchOnMount: 'always',
    staleTime: 0,
  })

  return { ...query, data: authenticated ? query.data : undefined }
}

function useStoreDesign() {
  const queryClient = useQueryClient()

  return (design: DesignDetail) => {
    queryClient.setQueryData(designKeys.detail(design.id), design)
    void queryClient.invalidateQueries({ queryKey: designKeys.lists() })
  }
}

export function useCreateDesignMutation() {
  const storeDesign = useStoreDesign()
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: (payload: CreateDesignPayload) => designService.create(payload),
    // Lỗi sau khi thiết kế đã được lưu (AI lỗi, không có phương án) vẫn để lại thiết kế DRAFT trong lịch sử.
    onError: () => void queryClient.invalidateQueries({ queryKey: designKeys.lists() }),
    onSuccess: storeDesign,
  })
}

export function useRegenerateDesignMutation(designId: string) {
  const storeDesign = useStoreDesign()
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: () => designService.regenerate(designId),
    onError: () => void queryClient.invalidateQueries({ queryKey: designKeys.detail(designId) }),
    onSuccess: storeDesign,
  })
}

export function useSelectVersionMutation(designId: string) {
  const storeDesign = useStoreDesign()
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: (versionId: string) => designService.selectVersion(designId, versionId),
    // Thiếu tồn hoặc thiết kế đã chốt: tải lại để cảnh báo và nút bấm phản ánh đúng trạng thái.
    onError: () => void queryClient.invalidateQueries({ queryKey: designKeys.detail(designId) }),
    onSuccess: storeDesign,
  })
}
