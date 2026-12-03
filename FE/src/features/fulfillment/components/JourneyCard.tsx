import { Badge, Box, HStack, Text } from '@chakra-ui/react'
import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'

import { JourneyStatusBadge } from '@/features/fulfillment/components/JourneyBadges'
import { ItemTypeBadge } from '@/features/fulfillment/components/JourneyPanels'
import type { JourneySummary } from '@/features/fulfillment/types/journey'
import { completedCount, stepLabels } from '@/features/fulfillment/utils/journeyHelpers'
import { formatDateOnly } from '@/shared/lib/formatDate'

const linkClass =
  'font-heading text-lg font-semibold text-text-heading no-underline hover:text-primary-main focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-main'

interface JourneyCardProps {
  /** Phần thao tác thêm dưới thẻ (ví dụ chọn florist nhanh cho admin). */
  actions?: ReactNode
  journey: JourneySummary
  /** Đường dẫn tới trang chi tiết (khác nhau giữa admin và florist). */
  to: string
}

export function JourneyCard({ actions, journey, to }: JourneyCardProps) {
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
        <HStack gap="2">
          <ItemTypeBadge itemType={journey.itemType} />
          {journey.steps.some((step) => step.status === 'REWORK_REQUIRED') ? (
            <Badge bg="accent.peach" borderRadius="full" color="accent.onPeach" px="2.5" py="0.5">
              Cần làm lại
            </Badge>
          ) : null}
          <JourneyStatusBadge status={journey.status} />
        </HStack>
      </HStack>

      <HStack color="text.muted" flexWrap="wrap" fontSize="sm" gap="4" mt="3">
        <Text>Giao ngày {formatDateOnly(journey.deliveryDate)}</Text>
        <Text>
          Tiến độ {completedCount(journey.steps)}/{journey.steps.length || 5}
          {journey.currentStep && journey.status !== 'CANCELLED' ? ` · đang ở: ${stepLabels[journey.currentStep]}` : ''}
        </Text>
        <Text>{journey.floristName ? `Florist: ${journey.floristName}` : 'Chưa phân công'}</Text>
      </HStack>
      {actions}
    </Box>
  )
}
