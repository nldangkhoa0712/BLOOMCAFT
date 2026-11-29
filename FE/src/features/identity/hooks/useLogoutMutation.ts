import { useMutation, useQueryClient } from '@tanstack/react-query'

import { useAppDispatch } from '@/app/store/hooks'
import { addressKeys } from '@/features/addresses/hooks/addressKeys'
import { cartKeys } from '@/features/cart/hooks/cartKeys'
import { identityService } from '@/features/identity/api/identityService'
import { identityKeys } from '@/features/identity/hooks/identityKeys'
import { sessionCleared } from '@/features/identity/store/authSlice'
import { orderKeys } from '@/features/orders/hooks/orderKeys'

export function useLogoutMutation() {
  const dispatch = useAppDispatch()
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: identityService.logout,
    mutationKey: [...identityKeys.all, 'logout'],
    onSettled: async () => {
      dispatch(sessionCleared())
      await queryClient.cancelQueries({ queryKey: identityKeys.all })
      queryClient.removeQueries({ queryKey: identityKeys.all })
      // Giỏ hàng là dữ liệu riêng của người dùng: không để lại cho người đăng nhập kế tiếp trên cùng trình duyệt.
      queryClient.removeQueries({ queryKey: cartKeys.all })
      queryClient.removeQueries({ queryKey: addressKeys.all })
      queryClient.removeQueries({ queryKey: orderKeys.all })
    },
  })
}
