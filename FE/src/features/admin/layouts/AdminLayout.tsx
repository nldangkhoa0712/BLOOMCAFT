import { Badge, Box, CloseButton, Drawer, Flex, HStack, IconButton, Portal, Text, VStack } from '@chakra-ui/react'
import {
  ArrowLeft,
  ClipboardList,
  Flower2,
  GalleryHorizontal,
  MenuIcon,
  Package,
  Route,
  ScrollText,
  ShieldCheck,
  Sparkles,
  Tags,
  UserCheck,
  Users,
  Warehouse,
  type LucideIcon,
} from 'lucide-react'
import { useState } from 'react'
import { Suspense } from 'react'
import { Link, NavLink, Outlet } from 'react-router-dom'

import { UserMenu } from '@/shared/layouts/UserMenu'
import { useRouteTitle } from '@/shared/lib/routeTitle'
import { ThemeSwitcher } from '@/shared/theme/ThemeSwitcher'
import { PageFallback } from '@/shared/ui/PageFallback'

interface AdminNavItem {
  icon: LucideIcon
  label: string
  to: string
}

const adminNavItems: AdminNavItem[] = [
  { icon: ClipboardList, label: 'Đơn hàng', to: '/admin/orders' },
  { icon: Package, label: 'Sản phẩm', to: '/admin/products' },
  { icon: Warehouse, label: 'Tồn kho', to: '/admin/inventory' },
  { icon: Flower2, label: 'Nguyên liệu', to: '/admin/ingredients' },
  { icon: ScrollText, label: 'Công thức', to: '/admin/recipes' },
  { icon: Route, label: 'Hành trình hoa', to: '/admin/journeys' },
  { icon: ShieldCheck, label: 'Kiểm tra chất lượng', to: '/admin/quality' },
  { icon: UserCheck, label: 'Phân công florist', to: '/admin/florists' },
  { icon: Tags, label: 'Danh mục', to: '/admin/categories' },
  { icon: Users, label: 'Người dùng', to: '/admin/users' },
  { icon: GalleryHorizontal, label: 'Banner', to: '/admin/banners' },
]

/** Chức năng chưa làm: vẫn có mục và trang giữ chỗ có nhãn rõ để người dùng biết đây là kế hoạch, không phải lỗi. */
const comingSoonNavItems: AdminNavItem[] = [{ icon: Sparkles, label: 'AI Designer', to: '/admin/ai-designer' }]

const linkClass =
  'flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium no-underline transition-colors motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-main'

function AdminNav({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <VStack align="stretch" as="nav" aria-label="Điều hướng quản trị" gap="1">
      {adminNavItems.map(({ icon: Icon, label, to }) => (
        <NavLink
          className={({ isActive }) =>
            `${linkClass} ${
              isActive
                ? 'bg-primary-soft text-primary-onSoft'
                : 'text-text-heading hover:bg-accent-peach hover:text-accent-onPeach'
            }`
          }
          key={to}
          onClick={onNavigate}
          to={to}
        >
          <Icon aria-hidden size={18} />
          {label}
        </NavLink>
      ))}
      <Box borderColor="border.default" borderTopWidth="1px" mt="3" pt="3">
        <HStack gap="2" px="3" pb="1">
          <Text color="text.muted" fontSize="xs" fontWeight="semibold" letterSpacing="0.08em" textTransform="uppercase">
            Sắp ra mắt
          </Text>
        </HStack>
        {comingSoonNavItems.map(({ icon: Icon, label, to }) => (
          <NavLink
            className={({ isActive }) =>
              `${linkClass} ${
                isActive
                  ? 'bg-primary-soft text-primary-onSoft'
                  : 'text-text-muted hover:bg-accent-peach hover:text-accent-onPeach'
              }`
            }
            key={to}
            onClick={onNavigate}
            to={to}
          >
            <Icon aria-hidden size={18} />
            <span className="flex-1">{label}</span>
            <Badge
              bg="accent.peach"
              borderColor="accent.peach"
              borderRadius="full"
              borderWidth="1px"
              color="accent.onPeach"
              fontSize="2xs"
              px="1.5"
            >
              Sắp có
            </Badge>
          </NavLink>
        ))}
      </Box>
      <Box borderColor="border.default" borderTopWidth="1px" mt="3" pt="3">
        <Link
          className={`${linkClass} text-text-muted hover:bg-accent-peach hover:text-accent-onPeach`}
          onClick={onNavigate}
          to="/"
        >
          <ArrowLeft aria-hidden size={18} />
          Về trang bán hàng
        </Link>
      </Box>
    </VStack>
  )
}

function MobileAdminNav() {
  const [open, setOpen] = useState(false)

  return (
    <Drawer.Root onOpenChange={(event) => setOpen(event.open)} open={open} placement="start">
      <Drawer.Trigger asChild>
        <IconButton
          aria-label="Mở menu quản trị"
          boxSize="11"
          color="text.heading"
          variant="plain"
          _focusVisible={{ outlineColor: 'primary.main', outlineOffset: '2px' }}
          _hover={{ bg: 'accent.peach', color: 'accent.onPeach' }}
        >
          <MenuIcon aria-hidden size={22} />
        </IconButton>
      </Drawer.Trigger>
      <Portal>
        <Drawer.Backdrop />
        <Drawer.Positioner>
          <Drawer.Content bg="surface.card" color="text.body">
            <Drawer.Header>
              <Drawer.Title color="text.heading">Quản trị BloomCraft</Drawer.Title>
            </Drawer.Header>
            <Drawer.Body>
              <AdminNav onNavigate={() => setOpen(false)} />
            </Drawer.Body>
            <Drawer.CloseTrigger asChild>
              <CloseButton aria-label="Đóng menu quản trị" />
            </Drawer.CloseTrigger>
          </Drawer.Content>
        </Drawer.Positioner>
      </Portal>
    </Drawer.Root>
  )
}

/** Layout riêng cho khu quản trị: gọn, ưu tiên bảng/biểu mẫu, khác storefront. */
export function AdminLayout() {
  useRouteTitle()
  return (
    <Flex bg="background.main" color="text.body" direction="column" minH="100vh">
      <Box
        as="header"
        bg="background.secondary"
        borderBottomWidth="1px"
        borderColor="border.default"
        px={{ base: '3', md: '6' }}
        py="3"
      >
        <Flex align="center" justify="space-between">
          <HStack gap="2">
            <Box display={{ base: 'block', md: 'none' }}>
              <MobileAdminNav />
            </Box>
            <Link
              aria-label="BloomCraft - Quản trị"
              className="font-heading text-xl font-semibold tracking-tight text-primary-main no-underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-main"
              to="/admin/products"
            >
              BloomCraft
            </Link>
            <Text color="text.muted" display={{ base: 'none', sm: 'block' }} fontSize="sm">
              Quản trị
            </Text>
          </HStack>
          <HStack gap={{ base: '1', md: '3' }}>
            <ThemeSwitcher />
            <UserMenu />
          </HStack>
        </Flex>
      </Box>

      <Flex flex="1">
        <Box
          as="aside"
          bg="background.secondary"
          borderColor="border.default"
          borderRightWidth="1px"
          display={{ base: 'none', md: 'block' }}
          flexShrink={0}
          p="4"
          w="64"
        >
          <AdminNav />
        </Box>
        <Box as="main" flex="1" minW="0" px={{ base: '4', md: '8' }} py={{ base: '6', md: '8' }}>
          <Suspense fallback={<PageFallback />}>
            <Outlet />
          </Suspense>
        </Box>
      </Flex>
    </Flex>
  )
}
