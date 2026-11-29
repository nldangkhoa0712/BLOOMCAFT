import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { adminUserService } from '@/features/admin/api/adminUserService'
import { adminUserKeys } from '@/features/admin/hooks/adminUserKeys'
import type { AdminUserListParams } from '@/features/admin/types/adminUser'

export function useAdminUsersQuery(params: AdminUserListParams) {
  return useQuery({
    placeholderData: keepPreviousData,
    queryFn: () => adminUserService.list(params),
    queryKey: adminUserKeys.list(params),
  })
}

export function useAdminUserQuery(userId: string) {
  return useQuery({
    enabled: userId !== '',
    queryFn: () => adminUserService.get(userId),
    queryKey: adminUserKeys.detail(userId),
  })
}

/** Khóa hoặc mở khóa; dù thành công hay lỗi đều tải lại để UI khớp với server (admin khác có thể đã đổi trạng thái). */
export function useChangeUserStatusMutation(userId: string) {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: (action: 'lock' | 'unlock') =>
      action === 'lock' ? adminUserService.lock(userId) : adminUserService.unlock(userId),
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: adminUserKeys.detail(userId) })
      void queryClient.invalidateQueries({ queryKey: adminUserKeys.lists() })
    },
    onSuccess: (user) => queryClient.setQueryData(adminUserKeys.detail(userId), user),
  })
}
