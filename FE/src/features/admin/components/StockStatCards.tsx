import { Box, Text } from '@chakra-ui/react'

interface StatProps {
  hint?: string
  label: string
  value: string
}

function Stat({ hint, label, value }: StatProps) {
  return (
    <Box bg="surface.card" borderColor="border.default" borderRadius="xl" borderWidth="1px" p="4">
      <Text color="text.muted" fontSize="sm">
        {label}
      </Text>
      <Text color="text.heading" fontSize="2xl" fontWeight="semibold">
        {value}
      </Text>
      {hint ? (
        <Text color="text.muted" fontSize="xs">
          {hint}
        </Text>
      ) : null}
    </Box>
  )
}

interface StockStatCardsProps {
  available: string
  onHand: string
  reserved: string
  unit: string
}

/** Ba chỉ số của một mặt hàng: tồn thực tế, đang giữ chỗ cho đơn, và tồn khả dụng để bán. */
export function StockStatCards({ available, onHand, reserved, unit }: StockStatCardsProps) {
  return (
    <Box display="grid" gap="3" gridTemplateColumns={{ base: '1fr', sm: 'repeat(3, minmax(0, 1fr))' }}>
      <Stat hint={unit} label="Tồn thực tế" value={onHand} />
      <Stat hint="Đã giữ cho các đơn chưa giao" label="Đang giữ chỗ" value={reserved} />
      <Stat hint="Có thể bán thêm" label="Khả dụng" value={available} />
    </Box>
  )
}
