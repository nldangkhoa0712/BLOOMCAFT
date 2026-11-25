import { HStack, IconButton, Menu, Portal } from '@chakra-ui/react'
import { MenuIcon } from 'lucide-react'
import { NavLink, useNavigate } from 'react-router-dom'

import { navItems } from '@/shared/layouts/navItems'

const linkClass =
  'rounded-full px-4 py-2 text-sm font-medium no-underline transition-colors motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-main'

/** Link điều hướng ở giữa Navbar (từ màn hình md trở lên). */
export function DesktopNav() {
  return (
    <HStack as="nav" aria-label="Điều hướng chính" gap="1">
      {navItems.map((item) => (
        <NavLink
          className={({ isActive }) =>
            `${linkClass} ${
              isActive
                ? 'bg-primary-soft text-primary-onSoft'
                : 'text-text-heading hover:bg-accent-peach hover:text-accent-onPeach'
            }`
          }
          end={item.end}
          key={item.to}
          to={item.to}
        >
          {item.label}
        </NavLink>
      ))}
    </HStack>
  )
}

/** Nút hamburger mở danh sách link trên mobile. */
export function MobileNav() {
  const navigate = useNavigate()

  return (
    <Menu.Root onSelect={({ value }) => navigate(value)}>
      <Menu.Trigger asChild>
        <IconButton
          aria-label="Mở menu điều hướng"
          boxSize="11"
          color="text.heading"
          variant="plain"
          _focusVisible={{ outlineColor: 'primary.main', outlineOffset: '2px' }}
          _hover={{ bg: 'accent.peach', color: 'accent.onPeach' }}
        >
          <MenuIcon aria-hidden size={22} />
        </IconButton>
      </Menu.Trigger>
      <Portal>
        <Menu.Positioner>
          <Menu.Content
            bg="surface.card"
            borderColor="border.default"
            borderWidth="1px"
            color="text.body"
            minW="12rem"
          >
            {navItems.map((item) => (
              <Menu.Item
                _highlighted={{ bg: 'primary.soft', color: 'primary.onSoft' }}
                key={item.to}
                value={item.to}
              >
                {item.label}
              </Menu.Item>
            ))}
          </Menu.Content>
        </Menu.Positioner>
      </Portal>
    </Menu.Root>
  )
}
