import { Box, Text } from '@chakra-ui/react'
import { useNavigate } from 'react-router-dom'

import { GoogleSignInButton } from '@/features/identity/components/GoogleSignInButton'
import { useGoogleLoginMutation } from '@/features/identity/hooks/useGoogleLoginMutation'
import { env } from '@/shared/config/env'

/** Khối "hoặc" cùng nút Google dưới form đăng nhập hoặc đăng ký. Ẩn hoàn toàn khi chưa cấu hình Client ID. */
export function SocialLoginSection({ returnTo = '/' }: { returnTo?: string }) {
  const navigate = useNavigate()
  const googleLogin = useGoogleLoginMutation()

  if (!env.googleClientId) return null

  return (
    <Box>
      <Box alignItems="center" display="flex" gap="3" mb="4">
        <Box borderColor="border.default" borderTopWidth="1px" flex="1" />
        <Text color="text.muted" fontSize="sm">
          hoặc
        </Text>
        <Box borderColor="border.default" borderTopWidth="1px" flex="1" />
      </Box>
      <GoogleSignInButton
        onCredential={async (idToken) => {
          await googleLogin.mutateAsync({ idToken, rememberMe: false })
          navigate(returnTo, { replace: true })
        }}
      />
    </Box>
  )
}
