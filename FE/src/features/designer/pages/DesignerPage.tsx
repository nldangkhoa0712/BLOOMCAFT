import { Box, Heading, Text } from '@chakra-ui/react'
import { History } from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'

import { DesignForm } from '@/features/designer/components/DesignForm'
import { useCreateDesignMutation } from '@/features/designer/hooks/useDesigns'
import type { CreateDesignPayload } from '@/features/designer/types/design'

export function DesignerPage() {
  const navigate = useNavigate()
  const createDesign = useCreateDesignMutation()

  async function handleSubmit(payload: CreateDesignPayload) {
    const design = await createDesign.mutateAsync(payload)
    navigate(`/designer/${design.id}`, { state: { justGenerated: true } })
  }

  return (
    <Box as="section" mx="auto" maxW="3xl" py={{ base: '8', md: '12' }}>
      <Heading as="h1" color="text.heading" size={{ base: '3xl', md: '4xl' }}>
        AI Designer
      </Heading>
      <Text color="text.muted" mt="2">
        Mô tả bó hoa bạn mong muốn, AI sẽ đề xuất tối đa 3 phương án từ nguyên liệu đang có tại cửa hàng, kèm giá dự
        kiến.
      </Text>
      <Link
        className="mt-3 inline-flex items-center gap-2 text-sm text-primary-main no-underline hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-main"
        to="/designer/history"
      >
        <History aria-hidden size={16} />
        Xem lịch sử thiết kế
      </Link>

      <Box
        bg="surface.card"
        borderColor="border.default"
        borderRadius="2xl"
        borderWidth="1px"
        mt="6"
        p={{ base: '4', md: '6' }}
      >
        <DesignForm onSubmit={handleSubmit} />
      </Box>
    </Box>
  )
}
