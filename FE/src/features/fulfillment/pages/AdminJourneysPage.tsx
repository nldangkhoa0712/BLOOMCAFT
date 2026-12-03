import { Box, Heading, Input, Text } from '@chakra-ui/react'
import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'

import { AdminSelect } from '@/features/admin/components/AdminSelect'
import { FilterLabel } from '@/features/fulfillment/components/FilterLabel'
import { JourneyList } from '@/features/fulfillment/components/JourneyList'
import { useFloristsQuery } from '@/features/fulfillment/hooks/useJourneys'
import type { JourneyListParams, JourneyStatus } from '@/features/fulfillment/types/journey'
import { journeyStatusLabels, journeyStatusValues } from '@/features/fulfillment/utils/journeyHelpers'

const SEARCH_DEBOUNCE_MS = 400
const PAGE_SIZE = 20

function readParams(searchParams: URLSearchParams): JourneyListParams {
  const page = Number(searchParams.get('page'))
  const status = searchParams.get('status') as JourneyStatus | null
  const assigned = searchParams.get('assigned')
  const itemType = searchParams.get('itemType')

  return {
    assigned: assigned === 'true' ? true : assigned === 'false' ? false : undefined,
    floristId: searchParams.get('floristId') || undefined,
    itemType: itemType === 'CUSTOM' || itemType === 'STANDARD' ? itemType : undefined,
    limit: PAGE_SIZE,
    page: Number.isInteger(page) && page > 0 ? page : 1,
    search: searchParams.get('search')?.trim() || undefined,
    status: status && journeyStatusValues.includes(status) ? status : undefined,
  }
}

export function AdminJourneysPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const params = readParams(searchParams)
  const floristsQuery = useFloristsQuery()
  const [searchDraft, setSearchDraft] = useState(params.search ?? '')

  useEffect(() => {
    const trimmed = searchDraft.trim()
    const timer = window.setTimeout(() => {
      setSearchParams(
        (current) => {
          if ((current.get('search') ?? '') === trimmed) return current
          const next = new URLSearchParams(current)
          if (trimmed) next.set('search', trimmed)
          else next.delete('search')
          next.delete('page')
          return next
        },
        { replace: true },
      )
    }, SEARCH_DEBOUNCE_MS)
    return () => window.clearTimeout(timer)
  }, [searchDraft, setSearchParams])

  function setFilter(key: 'assigned' | 'floristId' | 'itemType' | 'status', value: string) {
    setSearchParams((current) => {
      const next = new URLSearchParams(current)
      if (value) next.set(key, value)
      else next.delete(key)
      next.delete('page')
      return next
    })
  }

  return (
    <Box as="section">
      <Heading as="h1" color="text.heading" size="2xl">
        Hành trình hoa
      </Heading>
      <Text color="text.muted" mt="1">
        Mỗi bó hoa của đơn đã xác nhận có một hành trình: chuẩn bị, cắm hoa, kiểm tra, sẵn sàng, bàn giao.
      </Text>

      <Box display="grid" gap="3" gridTemplateColumns={{ base: 'minmax(0, 1fr)', md: 'repeat(2, minmax(0, 1fr))', xl: 'minmax(0, 2fr) repeat(4, minmax(0, 1fr))' }} my="6">
        <Box>
          <FilterLabel htmlFor="journey-search">
            Tìm theo mã đơn</FilterLabel>
          <Input
            bg="surface.card"
            borderColor="border.default"
            id="journey-search"
            onChange={(event) => setSearchDraft(event.target.value)}
            placeholder="Ví dụ BC-261129"
            value={searchDraft}
          />
        </Box>
        <Box>
          <FilterLabel htmlFor="journey-status">
            Trạng thái</FilterLabel>
          <AdminSelect id="journey-status" onChange={(event) => setFilter('status', event.target.value)} value={params.status ?? ''}>
            <option value="">Tất cả</option>
            {journeyStatusValues.map((status) => (
              <option key={status} value={status}>
                {journeyStatusLabels[status]}
              </option>
            ))}
          </AdminSelect>
        </Box>
        <Box>
          <FilterLabel htmlFor="journey-assigned">
            Phân công</FilterLabel>
          <AdminSelect
            id="journey-assigned"
            onChange={(event) => setFilter('assigned', event.target.value)}
            value={params.assigned === undefined ? '' : String(params.assigned)}
          >
            <option value="">Tất cả</option>
            <option value="false">Chưa phân công</option>
            <option value="true">Đã phân công</option>
          </AdminSelect>
        </Box>
        <Box>
          <FilterLabel htmlFor="journey-item-type">Loại bó hoa</FilterLabel>
          <AdminSelect id="journey-item-type" onChange={(event) => setFilter('itemType', event.target.value)} value={params.itemType ?? ''}>
            <option value="">Tất cả</option>
            <option value="CUSTOM">Thiết kế AI</option>
            <option value="STANDARD">Sản phẩm thường</option>
          </AdminSelect>
        </Box>
        <Box>
          <FilterLabel htmlFor="journey-florist">Florist</FilterLabel>
          <AdminSelect id="journey-florist" onChange={(event) => setFilter('floristId', event.target.value)} value={params.floristId ?? ''}>
            <option value="">Tất cả</option>
            {(floristsQuery.data ?? []).map((florist) => (
              <option key={florist.id} value={florist.id}>
                {florist.fullName}
              </option>
            ))}
          </AdminSelect>
        </Box>
      </Box>

      <JourneyList
        emptyText="Chưa có hành trình nào. Hành trình được tạo khi bạn xác nhận đơn hàng."
        onPageChange={(page) => {
          setSearchParams((current) => {
            const next = new URLSearchParams(current)
            if (page === 1) next.delete('page')
            else next.set('page', String(page))
            return next
          })
          window.scrollTo({ top: 0 })
        }}
        params={params}
        quickAssign
        scope="admin"
      />
    </Box>
  )
}
