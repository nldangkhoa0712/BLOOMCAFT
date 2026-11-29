import { Box, Text } from '@chakra-ui/react'

import type { JourneyScope } from '@/features/fulfillment/api/journeyService'
import { JourneyCard } from '@/features/fulfillment/components/JourneyCard'
import { useJourneysQuery } from '@/features/fulfillment/hooks/useJourneys'
import type { JourneyListParams } from '@/features/fulfillment/types/journey'
import { Pagination } from '@/features/catalog/components/Pagination'
import { PrimaryButton } from '@/shared/ui/PrimaryButton'

interface JourneyListProps {
  emptyText: string
  onPageChange?: (page: number) => void
  params: JourneyListParams
  scope: JourneyScope
}

/** Danh sách hành trình có trạng thái tải, lỗi, rỗng và phân trang; dùng cho admin, hàng chờ QC và việc của florist. */
export function JourneyList({ emptyText, onPageChange, params, scope }: JourneyListProps) {
  const query = useJourneysQuery(scope, params)
  const detailBase = scope === 'admin' ? '/admin/journeys' : '/florist/journeys'

  if (query.isPending) {
    return (
      <Box aria-label="Đang tải hành trình" py="10" role="status" textAlign="center">
        <Text color="text.muted">Đang tải...</Text>
      </Box>
    )
  }

  if (query.isError) {
    return (
      <Box py="10" role="alert" textAlign="center">
        <Text color="text.heading" fontWeight="semibold">
          Không tải được danh sách
        </Text>
        <Text color="text.muted" mt="1">
          {query.error.message}
        </Text>
        <PrimaryButton mt="4" onClick={() => query.refetch()}>
          Thử lại
        </PrimaryButton>
      </Box>
    )
  }

  const { journeys, meta } = query.data

  if (journeys.length === 0) {
    return (
      <Box py="10" textAlign="center">
        <Text color="text.muted">{emptyText}</Text>
      </Box>
    )
  }

  return (
    <>
      <Box aria-busy={query.isPlaceholderData} as="ul" display="grid" gap="4" m="0" opacity={query.isPlaceholderData ? 0.6 : 1} p="0">
        {journeys.map((journey) => (
          <JourneyCard journey={journey} key={journey.id} to={`${detailBase}/${journey.id}`} />
        ))}
      </Box>
      {onPageChange ? (
        <Box mt="8">
          <Pagination meta={meta} onPageChange={onPageChange} />
        </Box>
      ) : null}
    </>
  )
}
