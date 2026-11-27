import { chakra } from '@chakra-ui/react'

/** `<select>` gốc (tốt cho accessibility và mobile) với token của BloomCraft. */
export const AdminSelect = chakra('select', {
  base: {
    bg: 'surface.card',
    borderColor: 'border.default',
    borderRadius: 'md',
    borderWidth: '1px',
    color: 'text.body',
    h: '10',
    px: '3',
    w: 'full',
    _focusVisible: { borderColor: 'primary.main', outlineColor: 'primary.main' },
  },
})
