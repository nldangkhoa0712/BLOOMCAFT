import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { useAppSelector } from '@/app/store/hooks'
import { addressKeys } from '@/features/addresses/hooks/addressKeys'
import { cartKeys } from '@/features/cart/hooks/cartKeys'
import { catalogKeys } from '@/features/catalog/hooks/catalogKeys'
import { orderService } from '@/features/orders/api/orderService'
import { orderKeys } from '@/features/orders/hooks/orderKeys'
import type { CreateOrderPayload } from '@/features/orders/types/order'

function useAuthenticated(): boolean {
  return useAppSelector((state) => state.auth.status === 'authenticated')
}

/** Báo giá luôn lấy mới khi vào trang thanh toán: tồn kho và giá có thể đã đổi từ lúc thêm vào giỏ. */
export function useCheckoutQuoteQuery() {
  const authenticated = useAuthenticated()
  const query = useQuery({
    enabled: authenticated,
    queryFn: () => orderService.getQuote(),
    queryKey: orderKeys.quote(),
    refetchOnMount: 'always',
    staleTime: 0,
  })

  return { ...query, data: authenticated ? query.data : undefined }
}

export function useOrdersQuery(page: number) {
  const authenticated = useAuthenticated()
  const query = useQuery({
    enabled: authenticated,
    placeholderData: keepPreviousData,
    queryFn: () => orderService.list(page),
    queryKey: orderKeys.list(page),
    staleTime: 15_000,
  })

  return { ...query, data: authenticated ? query.data : undefined }
}

export function useOrderQuery(orderId: string) {
  const authenticated = useAuthenticated()
  const query = useQuery({
    enabled: authenticated,
    queryFn: () => orderService.get(orderId),
    queryKey: orderKeys.detail(orderId),
    staleTime: 15_000,
  })

  return { ...query, data: authenticated ? query.data : undefined }
}

export function useCreateOrderMutation() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: (payload: CreateOrderPayload) => orderService.create(payload),
    onError: () => {
      // Thiếu hàng hoặc giỏ đã đổi: tải lại giỏ và báo giá để người dùng thấy số liệu đúng.
      void queryClient.invalidateQueries({ queryKey: cartKeys.all })
      void queryClient.invalidateQueries({ queryKey: orderKeys.quote() })
    },
    onSuccess: (order) => {
      queryClient.setQueryData(orderKeys.detail(order.id), order)
      // Không đụng tới báo giá để trang checkout không nhấp nháy "giỏ trống" trước khi chuyển trang.
      void queryClient.invalidateQueries({ queryKey: cartKeys.all })
      void queryClient.invalidateQueries({ queryKey: orderKeys.lists() })
      void queryClient.invalidateQueries({ queryKey: addressKeys.all })
      // Tồn khả dụng của sản phẩm đã thay đổi do giữ chỗ.
      void queryClient.invalidateQueries({ queryKey: catalogKeys.all })
    },
  })
}

export function useCancelOrderMutation() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: (orderId: string) => orderService.cancel(orderId),
    onSettled: (_order, _error, orderId) => {
      void queryClient.invalidateQueries({ queryKey: orderKeys.detail(orderId) })
      void queryClient.invalidateQueries({ queryKey: orderKeys.lists() })
      void queryClient.invalidateQueries({ queryKey: catalogKeys.all })
    },
    onSuccess: (order) => queryClient.setQueryData(orderKeys.detail(order.id), order),
  })
}
