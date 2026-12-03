import { Avatar, Box, HStack, Menu, Portal, Text } from '@chakra-ui/react'
import { ChevronDown, Flower2, LogOut, Package, Settings, Sparkles, UserRound } from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'

import { useAppSelector } from '@/app/store/hooks'
import { useLogoutMutation } from '@/features/identity/hooks/useLogoutMutation'
import { useProfileQuery } from '@/features/identity/hooks/useProfileQuery'
import { PrimaryButton } from '@/shared/ui/PrimaryButton'

const guestLinkClass =
  'rounded-full px-3 py-2 text-sm font-medium text-text-heading no-underline hover:text-primary-main focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-main'

export function UserMenu() {
  const status = useAppSelector((state) => state.auth.status)

  return status === 'authenticated' ? <AuthenticatedMenu /> : <GuestMenu />
}

function GuestMenu() {
  return (
    <HStack gap={{ base: '1', md: '3' }}>
      {/* Màn nhỏ chỉ còn biểu tượng đăng nhập để thanh đầu trang không tràn ngang; đăng ký có trên trang đăng nhập. */}
      <Link aria-label="Đăng nhập" className={`${guestLinkClass} inline-flex min-h-11 min-w-11 items-center justify-center sm:hidden`} to="/login">
        <UserRound aria-hidden size={20} />
      </Link>
      <Link className={`${guestLinkClass} hidden sm:inline-block`} to="/login">
        Đăng nhập
      </Link>
      <PrimaryButton asChild borderRadius="full" display={{ base: 'none', sm: 'inline-flex' }} size="sm">
        <Link to="/register">Đăng ký</Link>
      </PrimaryButton>
    </HStack>
  )
}

function AuthenticatedMenu() {
  const navigate = useNavigate()
  const profileQuery = useProfileQuery()
  const logout = useLogoutMutation()
  const profile = profileQuery.data
  const displayName = profile?.fullName ?? 'Tài khoản'
  const isAdmin = profile?.roles.includes('ADMIN') ?? false
  const isFlorist = profile?.roles.includes('FLORIST') ?? false

  function handleSelect(value: string) {
    if (value === 'profile') navigate('/account/profile')
    if (value === 'orders') navigate('/account/orders')
    if (value === 'designs') navigate('/designer/history')
    if (value === 'florist') navigate('/florist')
    if (value === 'admin') navigate('/admin/products')
    if (value === 'logout') {
      logout.mutate(undefined, { onSettled: () => navigate('/', { replace: true }) })
    }
  }

  return (
    <Menu.Root onSelect={({ value }) => handleSelect(value)} positioning={{ placement: 'bottom-end' }}>
      <Menu.Trigger asChild>
        <Box
          aria-label={`Menu tài khoản của ${displayName}`}
          as="button"
          borderColor="transparent"
          borderRadius="full"
          borderWidth="1px"
          cursor="pointer"
          display="flex"
          alignItems="center"
          gap="2"
          minH="11"
          pl="1"
          pr={{ base: '2', md: '3' }}
          _focusVisible={{ outlineColor: 'primary.main', outlineOffset: '2px', outlineStyle: 'solid' }}
          _hover={{ bg: 'accent.peach', color: 'accent.onPeach' }}
        >
          <UserAvatar avatarUrl={profile?.avatarUrl ?? null} name={displayName} />
          <Text
            display={{ base: 'none', md: 'block' }}
            fontSize="sm"
            fontWeight="medium"
            maxW="10rem"
            truncate
          >
            {displayName}
          </Text>
          <ChevronDown aria-hidden size={16} />
        </Box>
      </Menu.Trigger>
      <Portal>
        <Menu.Positioner>
          <Menu.Content
            bg="surface.card"
            borderColor="border.default"
            borderWidth="1px"
            color="text.body"
            minW="14rem"
          >
            <Box borderBottomWidth="1px" borderColor="border.default" px="3" py="3">
              <Text color="text.heading" fontWeight="semibold" truncate>
                {displayName}
              </Text>
              {profile ? (
                <Text color="text.muted" fontSize="sm" truncate>
                  {profile.email}
                </Text>
              ) : null}
            </Box>
            <Menu.Item
              _highlighted={{ bg: 'primary.soft', color: 'primary.onSoft' }}
              value="profile"
            >
              <UserRound aria-hidden size={16} />
              Xem hồ sơ
            </Menu.Item>
            <Menu.Item
              _highlighted={{ bg: 'primary.soft', color: 'primary.onSoft' }}
              value="orders"
            >
              <Package aria-hidden size={16} />
              Đơn hàng của tôi
            </Menu.Item>
            <Menu.Item
              _highlighted={{ bg: 'primary.soft', color: 'primary.onSoft' }}
              value="designs"
            >
              <Sparkles aria-hidden size={16} />
              Thiết kế của tôi
            </Menu.Item>
            {isFlorist ? (
              <Menu.Item
                _highlighted={{ bg: 'primary.soft', color: 'primary.onSoft' }}
                value="florist"
              >
                <Flower2 aria-hidden size={16} />
                Công việc của tôi
              </Menu.Item>
            ) : null}
            {isAdmin ? (
              <Menu.Item
                _highlighted={{ bg: 'primary.soft', color: 'primary.onSoft' }}
                value="admin"
              >
                <Settings aria-hidden size={16} />
                Quản trị
              </Menu.Item>
            ) : null}
            <Menu.Separator borderColor="border.default" />
            <Menu.Item
              _highlighted={{ bg: 'primary.soft', color: 'primary.onSoft' }}
              disabled={logout.isPending}
              value="logout"
            >
              <LogOut aria-hidden size={16} />
              Đăng xuất
            </Menu.Item>
          </Menu.Content>
        </Menu.Positioner>
      </Portal>
    </Menu.Root>
  )
}

function UserAvatar({ avatarUrl, name }: { avatarUrl: string | null; name: string }) {
  return (
    <Avatar.Root bg="primary.soft" color="primary.onSoft" size="sm">
      <Avatar.Fallback name={name} />
      {avatarUrl ? <Avatar.Image alt="" src={avatarUrl} /> : null}
    </Avatar.Root>
  )
}
