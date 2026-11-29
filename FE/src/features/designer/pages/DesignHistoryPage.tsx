import { Box, Heading, HStack, Text } from '@chakra-ui/react'
import { Link, useSearchParams } from 'react-router-dom'

import { Pagination } from '@/features/catalog/components/Pagination'
import { DesignStatusBadge } from '@/features/designer/components/DesignStatusBadge'
import { useDesignsQuery } from '@/features/designer/hooks/useDesigns'
import type { DesignSummary } from '@/features/designer/types/design'
import { formatDateTime } from '@/shared/lib/formatDate'
import { formatVnd } from '@/shared/lib/formatPrice'
import { PrimaryButton } from '@/shared/ui/PrimaryButton'

const linkClass =
  'font-heading text-lg font-semibold text-text-heading no-underline hover:text-primary-main focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-main'

function parsePage(value: string | null): number {
  const page = Number(value)
  return Number.isInteger(page) && page >= 1 ? page : 1
}

function DesignCard({ design }: { design: DesignSummary }) {
  return (
    <Box
      as="li"
      bg="surface.card"
      borderColor="border.default"
      borderRadius="2xl"
      borderWidth="1px"
      p={{ base: '4', md: '5' }}
    >
      <HStack align="start" flexWrap="wrap" gap="3" justify="space-between">
        <Box minW="0">
          <Link className={linkClass} to={`/designer/${design.id}`}>
            <Text as="span" lineClamp="2">
              {design.originalPrompt}
            </Text>
          </Link>
          <Text color="text.muted" fontSize="sm" mt="1">
            Tạo lúc {formatDateTime(design.createdAt)}
            {design.occasion ? ` · ${design.occasion}` : ''}
          </Text>
        </Box>
        <DesignStatusBadge status={design.status} />
      </HStack>

      <HStack color="text.muted" flexWrap="wrap" fontSize="sm" gap="4" mt="3">
        <Text>{design.versionCount} phương án</Text>
        {design.budget ? <Text>Ngân sách {formatVnd(design.budget)}</Text> : null}
        {design.selectedPrice ? (
          <Text color="primary.main" fontWeight="semibold">
            Đã chọn: {formatVnd(design.selectedPrice)}
          </Text>
        ) : null}
      </HStack>
    </Box>
  )
}

export function DesignHistoryPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const page = parsePage(searchParams.get('page'))
  const designsQuery = useDesignsQuery(page)

  if (designsQuery.isPending) {
    return (
      <Box aria-label="Đang tải lịch sử thiết kế" py="16" role="status" textAlign="center">
        <Text color="text.muted">Đang tải lịch sử thiết kế...</Text>
      </Box>
    )
  }

  if (designsQuery.isError) {
    return (
      <Box py="16" role="alert" textAlign="center">
        <Heading as="h1" color="text.heading" size="2xl">
          Không tải được lịch sử thiết kế
        </Heading>
        <Text color="text.muted" mt="2">
          {designsQuery.error.message}
        </Text>
        <PrimaryButton mt="6" onClick={() => designsQuery.refetch()}>
          Thử lại
        </PrimaryButton>
      </Box>
    )
  }

  if (!designsQuery.data) return null
  const { designs, meta } = designsQuery.data

  return (
    <Box as="section" py={{ base: '8', md: '12' }}>
      <HStack flexWrap="wrap" gap="4" justify="space-between" mb="8">
        <Heading as="h1" color="text.heading" size={{ base: '3xl', md: '4xl' }}>
          Thiết kế của tôi
        </Heading>
        <PrimaryButton asChild>
          <Link to="/designer">Thiết kế bó hoa mới</Link>
        </PrimaryButton>
      </HStack>

      {designs.length === 0 ? (
        <Box py={{ base: '8', md: '12' }} textAlign="center">
          <Text color="text.muted">Bạn chưa có thiết kế nào.</Text>
          <PrimaryButton asChild mt="6" size="lg">
            <Link to="/designer">Bắt đầu thiết kế</Link>
          </PrimaryButton>
        </Box>
      ) : (
        <>
          <Box
            aria-busy={designsQuery.isPlaceholderData}
            as="ul"
            display="grid"
            gap="4"
            listStyleType="none"
            m="0"
            opacity={designsQuery.isPlaceholderData ? 0.6 : 1}
            p="0"
          >
            {designs.map((design) => (
              <DesignCard design={design} key={design.id} />
            ))}
          </Box>
          <Box mt="8">
            <Pagination
              meta={meta}
              onPageChange={(nextPage) => {
                setSearchParams(nextPage === 1 ? {} : { page: String(nextPage) })
                window.scrollTo({ top: 0 })
              }}
            />
          </Box>
        </>
      )}
    </Box>
  )
}
