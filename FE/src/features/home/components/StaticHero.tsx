import { Box, Heading, Text, VStack } from '@chakra-ui/react'
import { Link } from 'react-router-dom'

import { heroMinHeight } from '@/features/home/components/heroLayout'
import { PrimaryButton } from '@/shared/ui/PrimaryButton'

/** Hero tĩnh: hiển thị khi chưa có banner, đang tải hoặc tải banner lỗi. */
export function StaticHero() {
  return (
    <Box as="section" py={{ base: '10', md: '16' }}>
      <Box
        alignItems="center"
        bg="background.secondary"
        borderColor="border.default"
        borderRadius={{ base: '2xl', md: '3xl' }}
        borderWidth="1px"
        display="flex"
        minH={heroMinHeight}
        p={{ base: '7', md: '14' }}
      >
        <VStack align="start" gap="6" maxW="2xl">
          <Text className="text-sm font-bold uppercase tracking-[0.2em] text-primary-main">
            BloomCraft
          </Text>
          <Heading
            as="h1"
            color="text.heading"
            letterSpacing="tight"
            size={{ base: '4xl', md: '6xl' }}
          >
            Những bó hoa tinh tế, dành cho mỗi câu chuyện.
          </Heading>
          <Text color="text.muted" fontSize={{ base: 'lg', md: 'xl' }}>
            Khám phá các bó hoa được chăm chút từng chi tiết, sẵn sàng gửi tặng người thương
            trong những dịp đáng nhớ.
          </Text>
          <PrimaryButton asChild size="lg">
            <Link to="/products">Khám phá bộ sưu tập</Link>
          </PrimaryButton>
        </VStack>
      </Box>
    </Box>
  )
}
