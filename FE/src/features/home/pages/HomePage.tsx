import { Box, Heading, HStack, Text, VStack } from '@chakra-ui/react'
import { Link } from 'react-router-dom'

import { PrimaryButton } from '@/shared/ui/PrimaryButton'

export function HomePage() {
  return (
    <Box
      as="section"
      className="grid min-h-[calc(100vh-8rem)] place-items-center py-16 sm:py-24"
    >
      <Box
        bg="surface.card"
        borderColor="border.default"
        borderRadius={{ base: '2xl', md: '3xl' }}
        borderWidth="1px"
        maxW="3xl"
        p={{ base: '7', md: '12' }}
      >
        <VStack align="start" gap="6">
          <Text className="text-sm font-bold uppercase tracking-[0.2em] text-primary-main">
            BloomCraft
          </Text>

          <VStack align="start" gap="4">
            <Heading
              as="h1"
              color="text.heading"
              size={{ base: '4xl', md: '6xl' }}
              letterSpacing="tight"
            >
              Những bó hoa tinh tế, dành cho mỗi câu chuyện.
            </Heading>
            <Text color="text.muted" fontSize={{ base: 'lg', md: 'xl' }} maxW="2xl">
              Khám phá các bó hoa được chăm chút từng chi tiết, sẵn sàng gửi tặng người
              thương trong những dịp đáng nhớ.
            </Text>
          </VStack>

          <HStack gap="3" flexWrap="wrap">
            <PrimaryButton asChild size="lg">
              <Link to="/products">Khám phá bộ sưu tập</Link>
            </PrimaryButton>
          </HStack>
        </VStack>
      </Box>
    </Box>
  )
}
