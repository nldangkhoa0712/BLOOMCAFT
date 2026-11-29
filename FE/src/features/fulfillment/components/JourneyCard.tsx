import { Box, HStack, Text } from '@chakra-ui/react'
import { Link } from 'react-router-dom'

import { JourneyStatusBadge } from '@/features/fulfillment/components/JourneyBadges'
import type { JourneySummary } from '@/features/fulfillment/types/journey'
import { completedCount, stepLabels } from '@/features/fulfillment/utils/journeyHelpers'
import { formatDateOnly } from '@/shared/lib/formatDate'

const linkClass =
  'font-heading text-lg font-semibold text-text-heading no-underline hover:text-primary-main focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-main'

interface JourneyCardProps {
  journey: JourneySummary
  /** Đường dẫn tới trang chi tiết (khác nhau giữa admin và florist). */
  to: string
}

export function JourneyCard({ journey, to }: JourneyCardProps) {
  return (
    <Box
      as="li"
      bg="surface.card"
      borderColor="border.default"
      borderRadius="2xl"
      borderWidth="1px"
      listStyleType="none"
      p={{ base: '4', md: '5' }}
    >
      <HStack align="start" flexWrap="wrap" gap="3" justify="space-between">
        <Box minW="0">
          <Link className={linkClass} to={to}>
            Đơn {journey.orderNumber} · bó {journey.unitNumber}
          </Link>
          <Text color="text.body" fontSize="sm">
            {journey.itemName}
          </Text>
        </Box>
        <JourneyStatusBadge status={journey.status} />
      </HStack>

      <HStack color="text.muted" flexWrap="wrap" fontSize="sm" gap="4" mt="3">
        <Text>Giao ngày {formatDateOnly(journey.deliveryDate)}</Text>
        <Text>
          Tiến độ {completedCount(journey.steps)}/{journey.steps.length || 5}
          {journey.currentStep && journey.status !== 'CANCELLED' ? ` · đang ở: ${stepLabels[journey.currentStep]}` : ''}
        </Text>
        <Text>{journey.floristName ? `Florist: ${journey.floristName}` : 'Chưa phân công'}</Text>
      </HStack>
    </Box>
  )
}
