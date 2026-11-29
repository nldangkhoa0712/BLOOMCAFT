import type { AdminOrderListParams } from '@/features/admin/types/adminOrder'

export const adminOrderKeys = {
  all: ['admin', 'orders'] as const,
  detail: (orderId: string) => [...adminOrderKeys.all, 'detail', orderId] as const,
  list: (params: AdminOrderListParams) => [...adminOrderKeys.all, 'list', params] as const,
  lists: () => [...adminOrderKeys.all, 'list'] as const,
}
