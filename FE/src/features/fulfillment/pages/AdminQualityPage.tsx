import { Box, Heading, HStack, Text } from '@chakra-ui/react'
import { Link } from 'react-router-dom'

import { FinishedPhotos, QcPanel } from '@/features/fulfillment/components/QcPanel'
import { useJourneyQuery, useJourneysQuery } from '@/features/fulfillment/hooks/useJourneys'
import type { JourneySummary } from '@/features/fulfillment/types/journey'
import { cardProps } from '@/features/fulfillment/utils/cardStyles'
import { normalizeApiError } from '@/shared/api/errors'
import { formatDateOnly } from '@/shared/lib/formatDate'
import { PrimaryButton } from '@/shared/ui/PrimaryButton'

const params = { limit: 50, status: 'QC_PENDING' } as const

function QcQueueCard({ summary }: { summary: JourneySummary }) {
  const query = useJourneyQuery('admin', summary.id)

  return (
    <Box as="li" {...cardProps} listStyleType="none">
      <HStack flexWrap="wrap" gap="3" justify="space-between">
        <Box>
          <Link
            className="font-heading text-lg font-semibold text-text-heading no-underline hover:text-primary-main"
            to={`/admin/journeys/${summary.id}`}
          >
            Đơn {summary.orderNumber} · bó {summary.unitNumber}
          </Link>
          <Text color="text.body" fontSize="sm">
            {summary.itemName}
          </Text>
          <Text color="text.muted" fontSize="sm">
            Giao ngày {formatDateOnly(summary.deliveryDate)}
            {summary.floristName ? ` · Florist: ${summary.floristName}` : ''}
          </Text>
        </Box>
      </HStack>

      <Box mt="3">
        {query.isPending ? (
          <Text color="text.muted" fontSize="sm" role="status">
            Đang tải ảnh...
          </Text>
        ) : query.isError ? (
          <Text color="text.muted" fontSize="sm" role="alert">
            {normalizeApiError(query.error).message}
          </Text>
        ) : (
          <>
            <FinishedPhotos journey={query.data} max={4} />
            <QcPanel compact journey={query.data} />
          </>
        )}
      </Box>
    </Box>
  )
}

/** Hàng chờ kiểm tra chất lượng: xem ảnh thành phẩm và duyệt hoặc từ chối ngay trên thẻ. */
export function AdminQualityPage() {
  const query = useJourneysQuery('admin', params)

  return (
    <Box as="section">
      <Heading as="h1" color="text.heading" size="2xl">
        Kiểm tra chất lượng
        {query.data ? ` (${query.data.meta.totalItems})` : ''}
      </Heading>
      <Text color="text.muted" mt="1">
        Các bó hoa florist đã cắm xong và đang chờ bạn kiểm tra. Từ chối bắt buộc có lý do và bó hoa sẽ quay lại bước cắm hoa.
      </Text>

      <Box mt="6">
        {query.isPending ? (
          <Text color="text.muted" role="status">
            Đang tải...
          </Text>
        ) : query.isError ? (
          <Box role="alert">
            <Text color="text.muted">{normalizeApiError(query.error).message}</Text>
            <PrimaryButton mt="3" onClick={() => query.refetch()}>
              Thử lại
            </PrimaryButton>
          </Box>
        ) : query.data.journeys.length === 0 ? (
          <Text color="text.muted">Không có bó hoa nào đang chờ kiểm tra.</Text>
        ) : (
          <Box as="ul" display="grid" gap="4" m="0" p="0">
            {query.data.journeys.map((journey) => (
              <QcQueueCard key={journey.id} summary={journey} />
            ))}
          </Box>
        )}
      </Box>
    </Box>
  )
}
