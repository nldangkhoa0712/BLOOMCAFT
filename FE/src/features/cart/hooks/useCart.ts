import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { useAppSelector } from '@/app/store/hooks'
import { cartService } from '@/features/cart/api/cartService'
import { cartKeys } from '@/features/cart/hooks/cartKeys'
import type { Cart } from '@/features/cart/types/cart'

/** Giỏ hàng chỉ tồn tại khi đã đăng nhập; không gọi API và không trả dữ liệu cache cũ khi chưa đăng nhập. */
export function useCartQuery() {
  const authenticated = useAppSelector((state) => state.auth.status === 'authenticated')
  const query = useQuery({
    enabled: authenticated,
    queryFn: () => cartService.getCart(),
    queryKey: cartKeys.all,
    staleTime: 30_000,
  })

  return {
    ...query,
    data: authenticated ? query.data : undefined,
  }
}

/** Mọi thao tác trả về giỏ hàng mới nhất, ghi thẳng vào cache để UI cập nhật tức thì. */
function useCartMutation<TVariables>(mutationFn: (variables: TVariables) => Promise<Cart>) {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn,
    onError: () => queryClient.invalidateQueries({ queryKey: cartKeys.all }),
    onSuccess: (cart) => queryClient.setQueryData(cartKeys.all, cart),
  })
}

export function useAddToCartMutation() {
  return useCartMutation(({ productId, quantity }: { productId: string; quantity: number }) =>
    cartService.addItem(productId, quantity),
  )
}

export function useSetCartQuantityMutation() {
  return useCartMutation(({ productId, quantity }: { productId: string; quantity: number }) =>
    cartService.setQuantity(productId, quantity),
  )
}

export function useRemoveCartItemMutation() {
  return useCartMutation((productId: string) => cartService.removeItem(productId))
}

export function useClearCartMutation() {
  return useCartMutation(() => cartService.clear())
}
