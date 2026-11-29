import { useMutation, useQueryClient } from '@tanstack/react-query'

import { useAppDispatch } from '@/app/store/hooks'
import { identityService } from '@/features/identity/api/identityService'
import { identityKeys } from '@/features/identity/hooks/identityKeys'
import { sessionAuthenticated } from '@/features/identity/store/authSlice'

export function useGoogleLoginMutation() {
  const dispatch = useAppDispatch()
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: identityService.loginWithGoogle,
    mutationKey: [...identityKeys.all, 'google-login'],
    onSuccess: (result) => {
      queryClient.setQueryData(identityKeys.profile(), result.profile)
      dispatch(sessionAuthenticated(result.accessToken))
    },
  })
}
