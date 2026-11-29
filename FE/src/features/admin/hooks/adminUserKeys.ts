import type { AdminUserListParams } from '@/features/admin/types/adminUser'

export const adminUserKeys = {
  all: ['admin', 'users'] as const,
  detail: (userId: string) => [...adminUserKeys.all, 'detail', userId] as const,
  list: (params: AdminUserListParams) => [...adminUserKeys.all, 'list', params] as const,
  lists: () => [...adminUserKeys.all, 'list'] as const,
}
