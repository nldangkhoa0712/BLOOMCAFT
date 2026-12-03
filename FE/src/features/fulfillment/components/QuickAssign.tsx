import { Box, HStack, Text } from '@chakra-ui/react'
import { useState } from 'react'

import { AdminSelect } from '@/features/admin/components/AdminSelect'
import { useAssignMutation, useFloristsQuery } from '@/features/fulfillment/hooks/useJourneys'
import type { JourneySummary } from '@/features/fulfillment/types/journey'
import { normalizeApiError } from '@/shared/api/errors'
import { PrimaryButton } from '@/shared/ui/PrimaryButton'

/** Chọn và phân công florist ngay trên danh sách hành trình (admin), không cần mở từng hành trình. */
export function QuickAssign({ journey }: { journey: JourneySummary }) {
  const floristsQuery = useFloristsQuery()
  const assign = useAssignMutation(journey.id)
  const [floristId, setFloristId] = useState('')

  if (journey.status === 'CANCELLED' || journey.status === 'COMPLETED') return null

  return (
    <Box mt="3">
      <HStack align="center" flexWrap="wrap" gap="2">
        <Box flex="1" minW="12rem">
          <AdminSelect
            aria-label={`Chọn florist cho đơn ${journey.orderNumber} bó ${journey.unitNumber}`}
            onChange={(event) => setFloristId(event.target.value)}
            value={floristId}
          >
            <option value="">{floristsQuery.isPending ? 'Đang tải…' : journey.floristId ? 'Đổi người phụ trách' : 'Chọn người phụ trách'}</option>
            {(floristsQuery.data ?? []).map((florist) => (
              <option key={florist.id} value={florist.id}>
                {florist.fullName} ({florist.activeJourneys} việc đang làm)
              </option>
            ))}
          </AdminSelect>
        </Box>
        <PrimaryButton
          disabled={floristId === '' || floristId === journey.floristId}
          loading={assign.isPending}
          onClick={() => assign.mutate({ floristId }, { onSuccess: () => setFloristId('') })}
          size="sm"
        >
          {journey.floristId ? 'Đổi' : 'Phân công'}
        </PrimaryButton>
      </HStack>
      {assign.error ? (
        <Text color="primary.main" fontSize="sm" mt="1" role="alert">
          {normalizeApiError(assign.error).message}
        </Text>
      ) : null}
    </Box>
  )
}
