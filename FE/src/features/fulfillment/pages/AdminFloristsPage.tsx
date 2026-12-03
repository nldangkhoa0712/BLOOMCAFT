import { Box, Heading, Text } from '@chakra-ui/react'
import { Link } from 'react-router-dom'

import { JourneyList } from '@/features/fulfillment/components/JourneyList'
import { useFloristsQuery } from '@/features/fulfillment/hooks/useJourneys'
import { PrimaryButton } from '@/shared/ui/PrimaryButton'

const unassignedParams = { assigned: false, limit: 20, open: true } as const

/** Phân công florist: xem khối lượng việc của từng người và các bó hoa còn chưa có người phụ trách. */
export function AdminFloristsPage() {
  const floristsQuery = useFloristsQuery()

  return (
    <Box as="section" display="grid" gap="8">
      <Box>
        <Heading as="h1" color="text.heading" size="2xl">
          Phân công florist
        </Heading>
        <Text color="text.muted" mt="1">
          Chọn một bó hoa chưa phân công để giao cho florist. Số việc đang làm giúp bạn chia đều.
        </Text>
      </Box>

      <Box as="section" aria-labelledby="florist-list-heading">
        <Heading as="h2" color="text.heading" id="florist-list-heading" size="lg">
          Florist
        </Heading>
        {floristsQuery.isPending ? (
          <Text color="text.muted" mt="3" role="status">
            Đang tải...
          </Text>
        ) : floristsQuery.isError ? (
          <Box mt="3" role="alert">
            <Text color="text.muted">{floristsQuery.error.message}</Text>
            <PrimaryButton mt="3" onClick={() => floristsQuery.refetch()}>
              Thử lại
            </PrimaryButton>
          </Box>
        ) : floristsQuery.data.length === 0 ? (
          <Text color="text.muted" mt="3">
            Chưa có tài khoản florist nào. Cần cấp vai trò FLORIST cho người dùng trước.
          </Text>
        ) : (
          <Box as="ul" display="grid" gap="3" gridTemplateColumns={{ base: 'minmax(0, 1fr)', md: 'repeat(2, minmax(0, 1fr))', xl: 'repeat(3, minmax(0, 1fr))' }} m="0" mt="4" p="0">
            {floristsQuery.data.map((florist) => (
              <Box
                as="li"
                bg="surface.card"
                borderColor="border.default"
                borderRadius="2xl"
                borderWidth="1px"
                key={florist.id}
                listStyleType="none"
                minW="0"
                overflowWrap="anywhere"
                p="4"
              >
                <Text color="text.heading" fontWeight="semibold">
                  {florist.fullName}
                </Text>
                <Text color="text.muted" fontSize="sm">
                  {florist.email}
                </Text>
                <Text color="primary.main" fontWeight="semibold" mt="2">
                  {florist.activeJourneys} việc đang làm
                </Text>
                <Link
                  className="text-sm text-primary-main underline"
                  to={`/admin/journeys?floristId=${florist.id}`}
                >
                  Xem việc của {florist.fullName}
                </Link>
              </Box>
            ))}
          </Box>
        )}
      </Box>

      <Box as="section" aria-labelledby="unassigned-heading">
        <Heading as="h2" color="text.heading" id="unassigned-heading" size="lg">
          Chưa có người phụ trách
        </Heading>
        <Box mt="4">
          <JourneyList emptyText="Mọi bó hoa đều đã có người phụ trách." params={unassignedParams} scope="admin" />
        </Box>
      </Box>
    </Box>
  )
}
