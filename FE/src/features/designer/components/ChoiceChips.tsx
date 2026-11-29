import { Box, chakra, Text } from '@chakra-ui/react'
import { useId } from 'react'

const ChipButton = chakra('button')

interface ChoiceChipsProps {
  disabled?: boolean
  label: string
  /** Giới hạn số lựa chọn khi `multiple`. Chip chưa chọn bị khoá khi đã đủ. */
  max?: number
  multiple?: boolean
  onChange: (next: string[]) => void
  options: readonly string[]
  value: readonly string[]
}

/** Nhóm nút bật/tắt. Mỗi nút có `aria-pressed` nên dùng được bằng bàn phím và trình đọc màn hình. */
export function ChoiceChips({ disabled, label, max, multiple = false, onChange, options, value }: ChoiceChipsProps) {
  const labelId = useId()
  const full = multiple && max !== undefined && value.length >= max

  function toggle(option: string) {
    if (value.includes(option)) return onChange(value.filter((item) => item !== option))
    onChange(multiple ? [...value, option] : [option])
  }

  return (
    <Box>
      <Text color="text.body" fontWeight="semibold" id={labelId} mb="2">
        {label}
      </Text>
      <Box aria-labelledby={labelId} display="flex" flexWrap="wrap" gap="2" role="group">
        {options.map((option) => {
          const pressed = value.includes(option)
          const locked = disabled || (!pressed && full)

          return (
            <ChipButton
              aria-pressed={pressed}
              bg={pressed ? 'primary.soft' : 'surface.card'}
              borderColor={pressed ? 'primary.main' : 'border.default'}
              borderRadius="full"
              borderWidth="1px"
              color={pressed ? 'primary.onSoft' : 'text.body'}
              cursor={locked ? 'not-allowed' : 'pointer'}
              disabled={locked}
              fontSize="sm"
              fontWeight={pressed ? 'semibold' : 'medium'}
              key={option}
              minH="9"
              onClick={() => toggle(option)}
              opacity={locked && !pressed ? 0.55 : 1}
              px="4"
              type="button"
              _focusVisible={{ outlineColor: 'primary.main', outlineOffset: '2px', outlineStyle: 'solid' }}
              _hover={locked ? undefined : { bg: pressed ? 'primary.soft' : 'accent.peach', color: 'accent.onPeach' }}
            >
              {option}
            </ChipButton>
          )
        })}
      </Box>
    </Box>
  )
}
