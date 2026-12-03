import { Box, Container, Flex, HStack, Text } from '@chakra-ui/react'
import { Suspense } from 'react'
import { Link, Outlet } from 'react-router-dom'

import { CartButton } from '@/features/cart/components/CartButton'
import { DesktopNav, MobileNav } from '@/shared/layouts/MainNav'
import { UserMenu } from '@/shared/layouts/UserMenu'
import { useRouteTitle } from '@/shared/lib/routeTitle'
import { ThemeSwitcher } from '@/shared/theme/ThemeSwitcher'
import { PageFallback } from '@/shared/ui/PageFallback'

export function AppLayout() {
  useRouteTitle()
  return (
    <Flex bg="background.main" color="text.body" minH="100vh" direction="column">
      <Box
        as="header"
        bg="background.secondary"
        borderBottomWidth="1px"
        borderColor="border.default"
      >
        <Container maxW="7xl" py="3">
          {/* 3 vùng: logo trái, link ở giữa, tiện ích bên phải. */}
          <Box
            alignItems="center"
            display="grid"
            gap="4"
            gridTemplateColumns={{ base: '1fr auto', md: '1fr auto 1fr' }}
          >
            <HStack gap="1">
              <Box display={{ base: 'block', md: 'none' }}>
                <MobileNav />
              </Box>
              <Link
                aria-label="BloomCraft - Trang chủ"
                className="font-heading text-xl font-semibold tracking-tight text-primary-main no-underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-main"
                to="/"
              >
                BloomCraft
              </Link>
            </HStack>

            <Box display={{ base: 'none', md: 'block' }}>
              <DesktopNav />
            </Box>

            <HStack gap={{ base: '1', md: '3' }} justify="flex-end">
              <ThemeSwitcher />
              <CartButton />
              <UserMenu />
            </HStack>
          </Box>
        </Container>
      </Box>

      <Box as="main" flex="1">
        <Container maxW="7xl">
          <Suspense fallback={<PageFallback />}>
            <Outlet />
          </Suspense>
        </Container>
      </Box>

      <Box
        as="footer"
        bg="background.secondary"
        borderTopWidth="1px"
        borderColor="border.default"
      >
        <Container maxW="7xl" py="4">
          <Text color="text.muted" fontSize="sm">
            BloomCraft
          </Text>
        </Container>
      </Box>
    </Flex>
  )
}
