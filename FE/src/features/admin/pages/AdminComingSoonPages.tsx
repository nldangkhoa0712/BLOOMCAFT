import { Badge, Box, Heading, HStack, Text } from '@chakra-ui/react'
import { Link } from 'react-router-dom'

import { PrimaryButton } from '@/shared/ui/PrimaryButton'

interface ComingSoonProps {
  /** Mô tả ngắn chức năng sẽ có. */
  description: string
  /** Điều kiện hoặc dữ liệu liên quan, để người test biết vì sao chưa có. */
  note: string
  title: string
}

/** Trang giữ chỗ cho chức năng chưa làm, có nhãn rõ để người dùng không nhầm là lỗi. */
function ComingSoon({ description, note, title }: ComingSoonProps) {
  return (
    <Box as="section">
      <HStack flexWrap="wrap" gap="3" mb="6">
        <Heading as="h1" color="text.heading" size="2xl">
          {title}
        </Heading>
        <Badge
          bg="accent.peach"
          borderColor="accent.peach"
          borderRadius="full"
          borderWidth="1px"
          color="accent.onPeach"
          px="2.5"
          py="0.5"
        >
          Coming soon
        </Badge>
      </HStack>

      <Box
        bg="surface.card"
        borderColor="border.default"
        borderRadius="xl"
        borderStyle="dashed"
        borderWidth="1px"
        maxW="2xl"
        p={{ base: '5', md: '8' }}
      >
        <Text color="text.heading" fontWeight="semibold">
          Chức năng này đang được phát triển.
        </Text>
        <Text color="text.body" mt="2">
          {description}
        </Text>
        <Text color="text.muted" fontSize="sm" mt="3">
          {note}
        </Text>
        <PrimaryButton asChild mt="6" variant="outline">
          <Link to="/admin/orders">Về quản lý đơn hàng</Link>
        </PrimaryButton>
      </Box>
    </Box>
  )
}

export function AdminAiDesignerPage() {
  return (
    <ComingSoon
      description="Tư vấn và đề xuất bó hoa theo yêu cầu của khách bằng AI, kèm công thức nguyên liệu hợp lệ theo tồn kho."
      note="Cần công thức bó hoa và nguyên liệu làm dữ liệu nền. Việc tích hợp nhà cung cấp AI chưa được chọn."
      title="AI Designer"
    />
  )
}
