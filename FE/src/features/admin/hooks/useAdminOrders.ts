import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { adminOrderService } from '@/features/admin/api/adminOrderService'
import { adminOrderKeys } from '@/features/admin/hooks/adminOrderKeys'
import type {
  AdminOrderListParams,
  RefundOrderPayload,
  UpdateOrderDeliveryPayload,
  UpdateOrderStatusPayload,
} from '@/features/admin/types/adminOrder'
import { catalogKeys } from '@/features/catalog/hooks/catalogKeys'
import { orderKeys } from '@/features/orders/hooks/orderKeys'

export function useAdminOrdersQuery(params: AdminOrderListParams) {
  return useQuery({
    placeholderData: keepPreviousData,
    queryFn: () => adminOrderService.list(params),
    queryKey: adminOrderKeys.list(params),
  })
}

export function useAdminOrderQuery(orderId: string) {
  return useQuery({
    enabled: orderId !== '',
    queryFn: () => adminOrderService.get(orderId),
    queryKey: adminOrderKeys.detail(orderId),
  })
}

export function useUpdateOrderDeliveryMutation(orderId: string) {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: (payload: UpdateOrderDeliveryPayload) => adminOrderService.updateDelivery(orderId, payload),
    onSettled: () => {
      // Tải lại cả khi lỗi: đơn có thể vừa chuyển sang đang giao nên không còn sửa được.
      void queryClient.invalidateQueries({ queryKey: adminOrderKeys.detail(orderId) })
      void queryClient.invalidateQueries({ queryKey: adminOrderKeys.lists() })
      // Khách xem địa chỉ và ngày giao mới ở đơn của họ.
      void queryClient.invalidateQueries({ queryKey: orderKeys.all })
    },
    onSuccess: (order) => queryClient.setQueryData(adminOrderKeys.detail(orderId), order),
  })
}

export function useRefundOrderMutation(orderId: string) {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: (payload: RefundOrderPayload) => adminOrderService.refund(orderId, payload),
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: adminOrderKeys.detail(orderId) })
      void queryClient.invalidateQueries({ queryKey: adminOrderKeys.lists() })
      // Khách thấy trạng thái "Đã hoàn tiền" ở đơn của họ.
      void queryClient.invalidateQueries({ queryKey: orderKeys.all })
    },
    onSuccess: (order) => queryClient.setQueryData(adminOrderKeys.detail(orderId), order),
  })
}

export function useUpdateOrderStatusMutation(orderId: string) {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: (payload: UpdateOrderStatusPayload) => adminOrderService.updateStatus(orderId, payload),
    onSettled: () => {
      // Dù thành công hay lỗi (trạng thái có thể đã đổi do admin khác), tải lại để UI khớp với server.
      void queryClient.invalidateQueries({ queryKey: adminOrderKeys.detail(orderId) })
      void queryClient.invalidateQueries({ queryKey: adminOrderKeys.lists() })
      // Xuất kho và huỷ đơn làm đổi tồn khả dụng; đơn cũng hiển thị ở phía khách.
      void queryClient.invalidateQueries({ queryKey: catalogKeys.all })
      void queryClient.invalidateQueries({ queryKey: orderKeys.all })
    },
    onSuccess: (order) => queryClient.setQueryData(adminOrderKeys.detail(orderId), order),
  })
}
