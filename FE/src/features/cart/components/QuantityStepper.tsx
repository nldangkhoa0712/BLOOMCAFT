import { HStack, IconButton, Text } from '@chakra-ui/react'
import { Minus, Plus } from 'lucide-react'

interface QuantityStepperProps {
  disabled?: boolean
  /** Tên sản phẩm, dùng cho nhãn đọc màn hình. */
  label: string
  max: number
  min?: number
  onChange: (value: number) => void
  value: number
}

/** Bộ chọn số lượng bằng nút tăng/giảm, vùng bấm tối thiểu 44px cho thiết bị cảm ứng. */
export function QuantityStepper({ disabled = false, label, max, min = 1, onChange, value }: QuantityStepperProps) {
  return (
    <HStack
      aria-label={`Số lượng ${label}`}
      borderColor="border.default"
      borderRadius="full"
      borderWidth="1px"
      gap="0"
      role="group"
      w="fit-content"
    >
      <IconButton
        aria-label={`Giảm số lượng ${label}`}
        borderRadius="full"
        color="text.heading"
        disabled={disabled || value <= min}
        minH="11"
        minW="11"
        onClick={() => onChange(value - 1)}
        variant="plain"
        _focusVisible={{ outlineColor: 'primary.main', outlineOffset: '2px' }}
        _hover={{ bg: 'accent.peach', color: 'accent.onPeach' }}
      >
        <Minus aria-hidden size={16} />
      </IconButton>
      <Text aria-live="polite" color="text.heading" fontWeight="semibold" minW="8" textAlign="center">
        {value}
      </Text>
      <IconButton
        aria-label={`Tăng số lượng ${label}`}
        borderRadius="full"
        color="text.heading"
        disabled={disabled || value >= max}
        minH="11"
        minW="11"
        onClick={() => onChange(value + 1)}
        variant="plain"
        _focusVisible={{ outlineColor: 'primary.main', outlineOffset: '2px' }}
        _hover={{ bg: 'accent.peach', color: 'accent.onPeach' }}
      >
        <Plus aria-hidden size={16} />
      </IconButton>
    </HStack>
  )
}
