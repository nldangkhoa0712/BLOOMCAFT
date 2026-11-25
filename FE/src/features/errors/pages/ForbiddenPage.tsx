import { Heading, Text, VStack } from '@chakra-ui/react'
import { Link } from 'react-router-dom'

import { PrimaryButton } from '@/shared/ui/PrimaryButton'

export function ForbiddenPage() {
  return (
    <VStack as="section" justify="center" gap="5" minH="calc(100vh - 8rem)" textAlign="center">
      <Text className="text-sm font-bold uppercase tracking-[0.2em] text-primary-main">
        403
      </Text>
      <Heading as="h1" color="text.heading" size="3xl">
        Bạn không có quyền truy cập trang này.
      </Heading>
      <Text color="text.muted">Vui lòng đăng nhập bằng tài khoản có quyền phù hợp.</Text>
      <PrimaryButton asChild>
        <Link to="/">Về trang chủ</Link>
      </PrimaryButton>
    </VStack>
  )
}
