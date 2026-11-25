import { IconButton, Menu, Portal } from '@chakra-ui/react'
import { Check, Monitor, Moon, Sun, type LucideIcon } from 'lucide-react'

import {
  type ThemePreference,
  useThemePreference,
} from '@/shared/theme/useThemePreference'

const themeOptions: Array<{ icon: LucideIcon; label: string; value: ThemePreference }> = [
  { icon: Sun, label: 'Sáng', value: 'light' },
  { icon: Moon, label: 'Tối', value: 'dark' },
  { icon: Monitor, label: 'Hệ thống', value: 'system' },
]

function isThemePreference(value: string): value is ThemePreference {
  return themeOptions.some((option) => option.value === value)
}

export function ThemeSwitcher() {
  const { preference, setPreference } = useThemePreference()
  const current = themeOptions.find((option) => option.value === preference) ?? themeOptions[2]!
  const CurrentIcon = current.icon

  return (
    <Menu.Root
      onSelect={({ value }) => {
        if (isThemePreference(value)) setPreference(value)
      }}
    >
      <Menu.Trigger asChild>
        <IconButton
          aria-label={`Chế độ giao diện: ${current.label}. Nhấn để thay đổi`}
          bg="surface.card"
          borderColor="border.default"
          borderRadius="full"
          borderWidth="1px"
          color="text.heading"
          boxSize="11"
          variant="plain"
          _focusVisible={{ outlineColor: 'primary.main', outlineOffset: '2px' }}
          _hover={{ bg: 'accent.peach', color: 'accent.onPeach' }}
        >
          <CurrentIcon aria-hidden size={20} />
        </IconButton>
      </Menu.Trigger>
      <Portal>
        <Menu.Positioner>
          <Menu.Content
            bg="surface.card"
            borderColor="border.default"
            borderWidth="1px"
            color="text.body"
            minW="11rem"
          >
            {themeOptions.map(({ icon: Icon, label, value }) => (
              <Menu.Item
                _highlighted={{ bg: 'primary.soft', color: 'primary.onSoft' }}
                key={value}
                value={value}
              >
                <Icon aria-hidden size={16} />
                {label}
                {preference === value ? (
                  <Check aria-label="Đang chọn" className="ml-auto" size={16} />
                ) : null}
              </Menu.Item>
            ))}
          </Menu.Content>
        </Menu.Positioner>
      </Portal>
    </Menu.Root>
  )
}
