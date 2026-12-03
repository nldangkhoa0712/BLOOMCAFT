import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { useAppSelector } from '@/app/store/hooks'
import { addressKeys } from '@/features/addresses/hooks/addressKeys'
import { cartKeys } from '@/features/cart/hooks/cartKeys'
import { catalogKeys } from '@/features/catalog/hooks/catalogKeys'
import { designKeys } from '@/features/designer/hooks/designKeys'
import { orderService } from '@/features/orders/api/orderService'
import { orderKeys } from '@/features/orders/hooks/orderKeys'
import type { CreateDesignOrderPayload, CreateOrderPayload } from '@/features/orders/types/order'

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

/** Luôn lấy mới: tồn nguyên liệu và việc đã đặt mua hay chưa có thể đổi từ lúc chọn phương án. */
export function useDesignQuoteQuery(designId: string, versionId: string) {
  const authenticated = useAuthenticated()
  const query = useQuery({
    enabled: authenticated,
    queryFn: () => orderService.getDesignQuote(designId, versionId),
    queryKey: orderKeys.designQuote(designId, versionId),
    refetchOnMount: 'always',
    staleTime: 0,
  })

  return { ...query, data: authenticated ? query.data : undefined }
}

export function useCreateDesignOrderMutation() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: (payload: CreateDesignOrderPayload) => orderService.createFromDesign(payload),
    onError: (_error, payload) => {
      // Thiếu nguyên liệu hoặc đã đặt rồi: tải lại báo giá và thiết kế để số liệu đúng. Giỏ hàng không liên quan.
      void queryClient.invalidateQueries({ queryKey: orderKeys.designQuote(payload.designId, payload.versionId) })
      void queryClient.invalidateQueries({ queryKey: designKeys.detail(payload.designId) })
    },
    onSuccess: ({ payment: _payment, ...order }, payload) => {
      queryClient.setQueryData(orderKeys.detail(order.id), order)
      void queryClient.invalidateQueries({ queryKey: orderKeys.lists() })
      void queryClient.invalidateQueries({ queryKey: designKeys.detail(payload.designId) })
      void queryClient.invalidateQueries({ queryKey: designKeys.lists() })
      void queryClient.invalidateQueries({ queryKey: addressKeys.all })
    },
  })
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
    // Khách đang theo dõi hành trình làm hoa: tự làm mới mỗi 30 giây, dừng khi tab bị ẩn hoặc hành trình đã xong.
    refetchInterval: (current) => {
      const journeys = current.state.data?.journeys ?? []
      const active = journeys.some((journey) => journey.status !== 'COMPLETED' && journey.status !== 'CANCELLED')
      return active ? 30_000 : false
    },
    refetchIntervalInBackground: false,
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
    onSuccess: ({ payment: _payment, ...order }) => {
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

/** Tạo đường dẫn thanh toán VNPay (thanh toán lại); trả link để trang chuyển khách sang VNPay. */
export function usePayOrderMutation() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: (orderId: string) => orderService.pay(orderId),
    onError: (_error, orderId) => {
      // Đơn có thể đã quá hạn hoặc đã huỷ: tải lại để nút và trạng thái đúng.
      void queryClient.invalidateQueries({ queryKey: orderKeys.detail(orderId) })
    },
  })
}

/** Báo kết quả VNPay (trang Return) về BE; xong thì làm mới đơn và tồn kho. */
export function useConfirmVnpayReturnMutation() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: (params: Record<string, string>) => orderService.confirmVnpayReturn(params),
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: orderKeys.all })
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
