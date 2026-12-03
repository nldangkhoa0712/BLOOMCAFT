import { Box, Heading, HStack, Text, Textarea } from '@chakra-ui/react'
import { useState } from 'react'
import { Link } from 'react-router-dom'

import { AdminSelect } from '@/features/admin/components/AdminSelect'
import type { JourneyScope } from '@/features/fulfillment/api/journeyService'
import { FilterLabel } from '@/features/fulfillment/components/FilterLabel'
import { JourneyStatusBadge, StepStatusBadge } from '@/features/fulfillment/components/JourneyBadges'
import { AssignmentHistoryPanel, ItemTypeBadge, RecipePanel } from '@/features/fulfillment/components/JourneyPanels'
import { PhotoUploader } from '@/features/fulfillment/components/PhotoUploader'
import {
  useAddPhotoMutation,
  useAssignMutation,
  useFloristsQuery,
  useJourneyQuery,
  useReviewMutation,
  useStepMutation,
} from '@/features/fulfillment/hooks/useJourneys'
import type { JourneyDetail, StepAction, StepCode } from '@/features/fulfillment/types/journey'
import { cardProps } from '@/features/fulfillment/utils/cardStyles'
import { actionLabel, availableActions, stepLabels } from '@/features/fulfillment/utils/journeyHelpers'
import { FormErrorAlert } from '@/features/identity/components/FormErrorAlert'
import { normalizeApiError } from '@/shared/api/errors'
import { formatDateOnly, formatDateTime } from '@/shared/lib/formatDate'
import { PrimaryButton } from '@/shared/ui/PrimaryButton'

function AssignPanel({ journey }: { journey: JourneyDetail }) {
  const floristsQuery = useFloristsQuery()
  const assign = useAssignMutation(journey.id)
  const [floristId, setFloristId] = useState('')
  const closed = journey.status === 'CANCELLED' || journey.status === 'COMPLETED'

  return (
    <Box {...cardProps}>
      <Heading as="h2" color="text.heading" size="lg">
        Florist phụ trách
      </Heading>
      <Text color="text.body" mt="2">
        {journey.floristName ?? 'Chưa phân công'}
      </Text>
      {assign.error ? (
        <Box mt="3">
          <FormErrorAlert message={normalizeApiError(assign.error).message} />
        </Box>
      ) : null}
      {closed ? (
        <Text color="text.muted" fontSize="sm" mt="3">
          Hành trình đã kết thúc, không thể đổi người phụ trách.
        </Text>
      ) : (
        <HStack align="end" flexWrap="wrap" gap="3" mt="4">
          <Box flex="1" minW="14rem">
            <FilterLabel htmlFor="journey-florist">
              Chọn florist</FilterLabel>
            <AdminSelect id="journey-florist" onChange={(event) => setFloristId(event.target.value)} value={floristId}>
              <option value="">{floristsQuery.isPending ? 'Đang tải…' : 'Chọn người phụ trách'}</option>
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
          >
            {journey.floristId ? 'Đổi người phụ trách' : 'Phân công'}
          </PrimaryButton>
          {journey.floristId ? (
            <PrimaryButton disabled={assign.isPending} onClick={() => assign.mutate(null)} variant="outline">
              Bỏ phân công
            </PrimaryButton>
          ) : null}
        </HStack>
      )}
      {!floristsQuery.isPending && (floristsQuery.data ?? []).length === 0 ? (
        <Text color="text.muted" fontSize="sm" mt="3">
          Chưa có tài khoản florist nào. Cần cấp vai trò FLORIST cho người dùng trước.
        </Text>
      ) : null}
    </Box>
  )
}

function QcPanel({ journey }: { journey: JourneyDetail }) {
  const review = useReviewMutation(journey.id)
  const [remarks, setRemarks] = useState('')
  const [validation, setValidation] = useState<string | null>(null)

  function submit(result: 'APPROVED' | 'REJECTED') {
    const note = remarks.trim()
    if (result === 'REJECTED' && note === '') return setValidation('Cần nhập ghi chú khi từ chối')
    setValidation(null)
    review.mutate({ result, ...(note ? { remarks: note } : {}) }, { onSuccess: () => setRemarks('') })
  }

  return (
    <Box {...cardProps} borderColor="primary.main">
      <Heading as="h2" color="text.heading" size="lg">
        Kiểm tra chất lượng
      </Heading>
      <Text color="text.muted" fontSize="sm" mt="1">
        Bó hoa đã cắm xong và đang chờ kiểm tra. Từ chối bắt buộc có ghi chú để florist làm lại.
      </Text>
      {review.error ? (
        <Box mt="3">
          <FormErrorAlert message={normalizeApiError(review.error).message} />
        </Box>
      ) : null}
      <Textarea
        aria-label="Ghi chú kiểm tra"
        bg="surface.card"
        borderColor="border.default"
        maxLength={500}
        mt="3"
        onChange={(event) => setRemarks(event.target.value)}
        placeholder="Ghi chú (bắt buộc khi từ chối)"
        rows={3}
        value={remarks}
      />
      {validation ? (
        <Text color="primary.main" fontSize="sm" mt="1" role="alert">
          {validation}
        </Text>
      ) : null}
      <HStack gap="3" mt="3">
        <PrimaryButton loading={review.isPending && review.variables?.result === 'APPROVED'} onClick={() => submit('APPROVED')}>
          Duyệt
        </PrimaryButton>
        <PrimaryButton disabled={review.isPending} onClick={() => submit('REJECTED')} variant="outline">
          Từ chối, yêu cầu làm lại
        </PrimaryButton>
      </HStack>
    </Box>
  )
}

interface JourneyViewProps {
  journeyId: string
  scope: JourneyScope
}

/** Chi tiết một hành trình: các bước, thao tác theo vai trò, ảnh, QC và phân công (admin). Dùng chung cho admin và florist. */
export function JourneyView({ journeyId, scope }: JourneyViewProps) {
  const journeyQuery = useJourneyQuery(scope, journeyId)
  const stepMutation = useStepMutation(scope, journeyId)
  const addPhoto = useAddPhotoMutation(scope, journeyId)

  if (journeyQuery.isPending) {
    return (
      <Box aria-label="Đang tải hành trình" py="16" role="status" textAlign="center">
        <Text color="text.muted">Đang tải hành trình...</Text>
      </Box>
    )
  }

  if (journeyQuery.isError) {
    const notFound = normalizeApiError(journeyQuery.error).code === 'JOURNEY_NOT_FOUND'
    return (
      <Box py="16" role="alert" textAlign="center">
        <Heading as="h1" color="text.heading" size="2xl">
          {notFound ? 'Không tìm thấy hành trình' : 'Không tải được hành trình'}
        </Heading>
        <Text color="text.muted" mt="2">
          {journeyQuery.error.message}
        </Text>
        {notFound ? null : (
          <PrimaryButton mt="6" onClick={() => journeyQuery.refetch()}>
            Thử lại
          </PrimaryButton>
        )}
      </Box>
    )
  }

  const journey = journeyQuery.data
  const role = scope === 'admin' ? 'admin' : 'florist'
  const actions = availableActions(journey, role)
  const stepActions = actions.filter((action): action is Extract<StepAction, { step: StepCode }> => action.kind !== 'qc')
  const canQc = actions.some((action) => action.kind === 'qc')
  const canPhoto = journey.status !== 'CANCELLED'

  return (
    <Box as="section" display="grid" gap="6">
      <Box>
        <HStack flexWrap="wrap" gap="3" justify="space-between">
          <Box>
            <Heading as="h1" color="text.heading" size={{ base: '2xl', md: '3xl' }}>
              Đơn {journey.orderNumber} · bó {journey.unitNumber}
            </Heading>
            <Text color="text.body" mt="1">
              {journey.itemName}
            </Text>
            <Text color="text.muted" fontSize="sm">
              Người nhận {journey.recipientName} · giao ngày {formatDateOnly(journey.deliveryDate)}
              {scope === 'admin' ? (
                <>
                  {' · '}
                  <Link className="text-primary-main underline" to={`/admin/orders/${journey.orderId}`}>
                    Xem đơn hàng
                  </Link>
                </>
              ) : null}
            </Text>
          </Box>
          <HStack gap="2">
            <ItemTypeBadge itemType={journey.itemType} />
            <JourneyStatusBadge status={journey.status} />
          </HStack>
        </HStack>
      </Box>

      {stepMutation.error ? <FormErrorAlert message={normalizeApiError(stepMutation.error).message} /> : null}
      {addPhoto.error ? <FormErrorAlert message={normalizeApiError(addPhoto.error).message} /> : null}

      {stepActions.length > 0 ? (
        <Box {...cardProps} borderColor="primary.main">
          <Heading as="h2" color="text.heading" size="lg">
            Việc cần làm
          </Heading>
          <HStack flexWrap="wrap" gap="3" mt="3">
            {stepActions.map((action) => (
              <PrimaryButton
                key={`${action.kind}-${action.step}`}
                loading={stepMutation.isPending && stepMutation.variables?.step === action.step}
                onClick={() => stepMutation.mutate({ kind: action.kind, step: action.step })}
                size="lg"
              >
                {actionLabel(action)}
              </PrimaryButton>
            ))}
          </HStack>
        </Box>
      ) : null}

      {canQc ? <QcPanel journey={journey} /> : null}

      <RecipePanel journey={journey} />

      <Box {...cardProps}>
        <Heading as="h2" color="text.heading" size="lg">
          Các bước
        </Heading>
        <Box as="ol" display="grid" gap="5" listStyleType="none" m="0" mt="4" p="0">
          {journey.steps.map((step) => (
            <Box
              as="li"
              borderColor={step.status === 'IN_PROGRESS' || step.status === 'REWORK_REQUIRED' ? 'primary.main' : 'border.default'}
              borderLeftWidth="3px"
              key={step.id}
              pl="4"
            >
              <HStack flexWrap="wrap" gap="3" justify="space-between">
                <Text color="text.heading" fontWeight="semibold">
                  {stepLabels[step.code]}
                </Text>
                <StepStatusBadge status={step.status} />
              </HStack>
              <Text color="text.muted" fontSize="sm">
                {step.startedAt ? `Bắt đầu ${formatDateTime(step.startedAt)}` : 'Chưa bắt đầu'}
                {step.completedAt ? ` · xong ${formatDateTime(step.completedAt)}` : ''}
                {step.updatedByName ? ` · ${step.updatedByName}` : ''}
              </Text>
              {step.note ? (
                <Text color="text.body" fontSize="sm" mt="1">
                  Ghi chú: {step.note}
                </Text>
              ) : null}
              {step.photos.length > 0 ? (
                <Box display="grid" gap="2" gridTemplateColumns="repeat(auto-fill, minmax(7rem, 1fr))" mt="3">
                  {step.photos.map((photo) => (
                    <Box as="figure" key={photo.id} m="0">
                      <a href={photo.secureUrl} rel="noreferrer" target="_blank">
                        <img
                          alt={photo.caption ?? `Ảnh bước ${stepLabels[step.code]}`}
                          className="aspect-square w-full rounded-lg object-cover"
                          loading="lazy"
                          src={photo.secureUrl}
                        />
                      </a>
                      <Text as="figcaption" color="text.muted" fontSize="xs" mt="1">
                        {photo.isPublic ? 'Khách xem được' : 'Chỉ nội bộ'}
                        {photo.caption ? ` · ${photo.caption}` : ''}
                      </Text>
                    </Box>
                  ))}
                </Box>
              ) : null}
              {canPhoto && step.code !== 'QC' ? (
                <PhotoUploader
                  disabled={addPhoto.isPending}
                  onUpload={async (payload) => {
                    await addPhoto.mutateAsync({ payload, step: step.code })
                  }}
                  stepLabel={stepLabels[step.code]}
                />
              ) : null}
            </Box>
          ))}
        </Box>
      </Box>

      {scope === 'admin' ? <AssignPanel journey={journey} /> : null}
      {scope === 'admin' ? <AssignmentHistoryPanel journeyId={journey.id} /> : null}

      {journey.qualityChecks.length > 0 ? (
        <Box {...cardProps}>
          <Heading as="h2" color="text.heading" size="lg">
            Lịch sử kiểm tra chất lượng
          </Heading>
          <Box as="ul" display="grid" gap="3" listStyleType="none" m="0" mt="4" p="0">
            {journey.qualityChecks.map((check) => (
              <Box as="li" key={check.id}>
                <Text color="text.heading" fontWeight="semibold">
                  Lần {check.attemptNumber}: {check.result === 'APPROVED' ? 'Đã duyệt' : 'Từ chối'}
                </Text>
                <Text color="text.muted" fontSize="sm">
                  {check.reviewerName} · {formatDateTime(check.checkedAt)}
                </Text>
                {check.remarks ? (
                  <Text color="text.body" fontSize="sm">
                    {check.remarks}
                  </Text>
                ) : null}
              </Box>
            ))}
          </Box>
        </Box>
      ) : null}
    </Box>
  )
}
