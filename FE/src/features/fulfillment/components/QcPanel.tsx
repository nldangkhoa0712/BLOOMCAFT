import { Box, Heading, HStack, Text, Textarea } from '@chakra-ui/react'
import { useState } from 'react'

import { useReviewMutation } from '@/features/fulfillment/hooks/useJourneys'
import type { JourneyDetail } from '@/features/fulfillment/types/journey'
import { cardProps } from '@/features/fulfillment/utils/cardStyles'
import { FormErrorAlert } from '@/features/identity/components/FormErrorAlert'
import { normalizeApiError } from '@/shared/api/errors'
import { PrimaryButton } from '@/shared/ui/PrimaryButton'

/** Ảnh thành phẩm (bước cắm hoa) để QC xem; bấm vào để mở ảnh lớn. */
export function FinishedPhotos({ journey, max }: { journey: JourneyDetail; max?: number }) {
  const photos = journey.steps.find((step) => step.code === 'ARRANGING')?.photos ?? []
  const shown = max ? photos.slice(0, max) : photos

  if (photos.length === 0) {
    return (
      <Text color="text.muted" fontSize="sm" role="status">
        Florist chưa đính kèm ảnh thành phẩm.
      </Text>
    )
  }

  return (
    <Box>
      <Box display="grid" gap="2" gridTemplateColumns="repeat(auto-fill, minmax(6rem, 1fr))">
        {shown.map((photo) => (
          <a href={photo.secureUrl} key={photo.id} rel="noreferrer" target="_blank">
            <img
              alt={photo.caption ?? 'Ảnh thành phẩm, bấm để xem lớn'}
              className="aspect-square w-full rounded-lg object-cover"
              loading="lazy"
              src={photo.secureUrl}
            />
          </a>
        ))}
      </Box>
      {photos.length > shown.length ? (
        <Text color="text.muted" fontSize="xs" mt="1">
          và {photos.length - shown.length} ảnh khác
        </Text>
      ) : null}
    </Box>
  )
}

interface QcPanelProps {
  compact?: boolean
  journey: JourneyDetail
}

/** Duyệt hoặc từ chối bó hoa đang chờ kiểm tra. Từ chối bắt buộc có lý do. */
export function QcPanel({ compact = false, journey }: QcPanelProps) {
  const review = useReviewMutation(journey.id)
  const [remarks, setRemarks] = useState('')
  const [validation, setValidation] = useState<string | null>(null)

  function submit(result: 'APPROVED' | 'REJECTED') {
    const note = remarks.trim()
    if (result === 'REJECTED' && note === '') return setValidation('Cần nhập lý do khi từ chối')
    setValidation(null)
    review.mutate({ result, ...(note ? { remarks: note } : {}) }, { onSuccess: () => setRemarks('') })
  }

  return (
    <Box {...(compact ? {} : cardProps)} {...(compact ? {} : { borderColor: 'primary.main' })}>
      {compact ? null : (
        <>
          <Heading as="h2" color="text.heading" size="lg">
            Kiểm tra chất lượng
          </Heading>
          <Text color="text.muted" fontSize="sm" mt="1">
            Bó hoa đã cắm xong và đang chờ kiểm tra. Từ chối bắt buộc có lý do để florist làm lại.
          </Text>
        </>
      )}
      {review.error ? (
        <Box mt="3">
          <FormErrorAlert message={normalizeApiError(review.error).message} />
        </Box>
      ) : null}
      <Textarea
        aria-label={`Ghi chú kiểm tra bó ${journey.unitNumber} đơn ${journey.orderNumber}`}
        bg="surface.card"
        borderColor="border.default"
        maxLength={500}
        mt="3"
        onChange={(event) => setRemarks(event.target.value)}
        placeholder="Lý do (bắt buộc khi từ chối)"
        rows={compact ? 2 : 3}
        value={remarks}
      />
      {validation ? (
        <Text color="primary.main" fontSize="sm" mt="1" role="alert">
          {validation}
        </Text>
      ) : null}
      <HStack flexWrap="wrap" gap="3" mt="3">
        <PrimaryButton
          disabled={review.isPending && review.variables?.result !== 'APPROVED'}
          loading={review.isPending && review.variables?.result === 'APPROVED'}
          onClick={() => submit('APPROVED')}
        >
          Duyệt
        </PrimaryButton>
        <PrimaryButton
          disabled={review.isPending && review.variables?.result !== 'REJECTED'}
          loading={review.isPending && review.variables?.result === 'REJECTED'}
          onClick={() => submit('REJECTED')}
          variant="outline"
        >
          Từ chối, yêu cầu làm lại
        </PrimaryButton>
      </HStack>
    </Box>
  )
}
