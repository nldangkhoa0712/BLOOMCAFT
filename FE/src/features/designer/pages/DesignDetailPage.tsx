import { Badge, Box, Heading, HStack, Text } from '@chakra-ui/react'
import { CheckCircle2, RefreshCw } from 'lucide-react'
import { useState } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'

import { ConfirmDialog } from '@/features/admin/components/ConfirmDialog'
import { DesignStatusBadge } from '@/features/designer/components/DesignStatusBadge'
import { GeneratingPanel } from '@/features/designer/components/GeneratingPanel'
import { ProposalCard } from '@/features/designer/components/ProposalCard'
import {
  useDesignQuery,
  useRegenerateDesignMutation,
  useSelectVersionMutation,
} from '@/features/designer/hooks/useDesigns'
import type { DesignDetail, DesignVersion } from '@/features/designer/types/design'
import { designErrorMessage } from '@/features/designer/utils/designHelpers'
import { FormErrorAlert } from '@/features/identity/components/FormErrorAlert'
import { normalizeApiError } from '@/shared/api/errors'
import { formatDateTime } from '@/shared/lib/formatDate'
import { formatVnd } from '@/shared/lib/formatPrice'
import { PrimaryButton } from '@/shared/ui/PrimaryButton'

function isJustGenerated(state: unknown): boolean {
  return typeof state === 'object' && state !== null && 'justGenerated' in state && state.justGenerated === true
}

function RequirementChips({ design }: { design: DesignDetail }) {
  const chips = [
    ...(design.budget ? [`Ngân sách ${formatVnd(design.budget)}`] : []),
    ...(design.occasion ? [design.occasion] : []),
    ...(design.recipientType ? [`Tặng ${design.recipientType}`] : []),
    ...(design.style ? [design.style] : []),
    ...design.preferredColors,
  ]
  if (chips.length === 0) return null

  return (
    <HStack flexWrap="wrap" gap="2" mt="3">
      {chips.map((chip) => (
        <Badge
          bg="background.secondary"
          borderColor="border.default"
          borderRadius="full"
          borderWidth="1px"
          color="text.body"
          key={chip}
          px="2.5"
        >
          {chip}
        </Badge>
      ))}
    </HStack>
  )
}

export function DesignDetailPage() {
  const { designId = '' } = useParams()
  const location = useLocation()
  const designQuery = useDesignQuery(designId)
  const regenerate = useRegenerateDesignMutation(designId)
  const selectVersion = useSelectVersionMutation(designId)
  const [versionToSelect, setVersionToSelect] = useState<DesignVersion | null>(null)

  if (designQuery.isPending) {
    return (
      <Box aria-label="Đang tải thiết kế" py="16" role="status" textAlign="center">
        <Text color="text.muted">Đang tải thiết kế...</Text>
      </Box>
    )
  }

  if (designQuery.isError) {
    const notFound = normalizeApiError(designQuery.error).code === 'DESIGN_NOT_FOUND'

    return (
      <Box py="16" role="alert" textAlign="center">
        <Heading as="h1" color="text.heading" size="2xl">
          {notFound ? 'Không tìm thấy thiết kế' : 'Không tải được thiết kế'}
        </Heading>
        <Text color="text.muted" mt="2">
          {designQuery.error.message}
        </Text>
        {notFound ? (
          <PrimaryButton asChild mt="6">
            <Link to="/designer/history">Về lịch sử thiết kế</Link>
          </PrimaryButton>
        ) : (
          <PrimaryButton mt="6" onClick={() => designQuery.refetch()}>
            Thử lại
          </PrimaryButton>
        )}
      </Box>
    )
  }

  const design = designQuery.data
  if (!design) return null

  const confirmed = design.status === 'CONFIRMED'
  const justGenerated = isJustGenerated(location.state) && design.status === 'GENERATED'
  const regenerating = regenerate.isPending
  const actionError = regenerate.error ?? selectVersion.error
  const normalizedError = actionError ? normalizeApiError(actionError) : null

  function startRegenerate() {
    selectVersion.reset()
    regenerate.mutate()
  }

  function confirmSelect() {
    if (!versionToSelect) return
    regenerate.reset()
    selectVersion.mutate(versionToSelect.id, { onSettled: () => setVersionToSelect(null) })
  }

  return (
    <Box as="section" py={{ base: '8', md: '12' }}>
      <Link
        className="mb-4 inline-block text-sm text-text-muted no-underline hover:text-primary-main focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-main"
        to="/designer/history"
      >
        ← Thiết kế của tôi
      </Link>

      {justGenerated ? (
        <Box
          aria-live="polite"
          bg="accent.sage"
          borderRadius="2xl"
          color="accent.onSage"
          display="flex"
          gap="3"
          mb="6"
          p="4"
          role="status"
        >
          <CheckCircle2 aria-hidden className="mt-0.5 shrink-0" size={20} />
          <Box>
            <Text fontWeight="semibold">AI đã tạo xong phương án cho bạn!</Text>
            <Text fontSize="sm">Hãy xem các phương án bên dưới và chọn phương án bạn thích nhất.</Text>
          </Box>
        </Box>
      ) : null}

      <HStack align="start" flexWrap="wrap" gap="3" justify="space-between">
        <Box maxW="3xl" minW="0">
          <Heading as="h1" color="text.heading" size={{ base: '2xl', md: '3xl' }}>
            Thiết kế bó hoa
          </Heading>
          <Text color="text.body" mt="2">
            {design.originalPrompt}
          </Text>
          <Text color="text.muted" fontSize="sm" mt="1">
            Tạo lúc {formatDateTime(design.createdAt)}
          </Text>
        </Box>
        <DesignStatusBadge status={design.status} />
      </HStack>
      <RequirementChips design={design} />

      {confirmed ? (
        <Box
          bg="background.secondary"
          borderColor="primary.main"
          borderRadius="2xl"
          borderWidth="1px"
          mt="6"
          p="4"
          role="status"
        >
          <Text color="text.heading" fontWeight="semibold">
            Bạn đã chốt phương án cho thiết kế này.
          </Text>
          <Text color="text.body" fontSize="sm">
            Bấm "Đặt mua bó hoa này" ở phương án đã chọn, rồi chọn thanh toán khi nhận hàng (COD) hoặc qua VNPay. Giá và
            nguyên liệu được giữ theo đúng phương án bạn đã chọn.
          </Text>
        </Box>
      ) : null}

      {normalizedError ? (
        <Box mt="6">
          <FormErrorAlert message={designErrorMessage(normalizedError.code, normalizedError.message)} />
        </Box>
      ) : null}

      {regenerating ? (
        <Box mt="6">
          <GeneratingPanel />
        </Box>
      ) : null}

      {design.versions.length === 0 ? (
        <Box bg="surface.card" borderColor="border.default" borderRadius="2xl" borderWidth="1px" mt="6" p="8" textAlign="center">
          <Heading as="h2" color="text.heading" size="xl">
            Chưa có phương án
          </Heading>
          <Text color="text.muted" mt="2">
            Lần tạo trước chưa thành công. Yêu cầu của bạn đã được lưu, bạn có thể thử lại mà không cần nhập lại.
          </Text>
          {design.canRegenerate && !regenerating ? (
            <PrimaryButton mt="6" onClick={startRegenerate} size="lg">
              <RefreshCw aria-hidden size={18} />
              Thử lại
            </PrimaryButton>
          ) : null}
        </Box>
      ) : (
        <>
          <Box
            as="ul"
            display="grid"
            gap="6"
            gridTemplateColumns={{ base: 'minmax(0, 1fr)', md: 'repeat(2, minmax(0, 1fr))', xl: 'repeat(3, minmax(0, 1fr))' }}
            m="0"
            mt="6"
            p="0"
          >
            {design.versions.map((version) => (
              <ProposalCard
                budget={design.budget}
                designConfirmed={confirmed}
                designId={design.id}
                key={version.id}
                onSelect={() => setVersionToSelect(version)}
                version={version}
              />
            ))}
          </Box>

          {design.canRegenerate && !regenerating ? (
            <Box mt="8" textAlign="center">
              <PrimaryButton onClick={startRegenerate} size="lg" variant="outline">
                <RefreshCw aria-hidden size={18} />
                Tạo phương án khác
              </PrimaryButton>
              <Text color="text.muted" fontSize="xs" mt="2">
                Các phương án cũ vẫn được giữ lại. Mỗi người tạo tối đa 10 lần mỗi giờ.
              </Text>
            </Box>
          ) : null}
          <Text color="text.muted" fontSize="xs" mt="6" textAlign="center">
            Hình minh họa chỉ theo tông màu nguyên liệu, không phải ảnh bó hoa thật. Giá dự kiến do hệ thống tính từ
            nguyên liệu và công thực hiện.
          </Text>
        </>
      )}

      <ConfirmDialog
        confirmLabel="Chọn phương án"
        description={
          versionToSelect ? (
            <>
              Bạn chọn phương án {versionToSelect.versionNumber} với giá dự kiến{' '}
              <strong>{formatVnd(versionToSelect.estimatedPrice)}</strong>. Sau khi chọn, bạn không thể chọn phương án
              khác hoặc tạo lại cho thiết kế này.
            </>
          ) : null
        }
        loading={selectVersion.isPending}
        onCancel={() => setVersionToSelect(null)}
        onConfirm={confirmSelect}
        open={versionToSelect !== null}
        title="Chốt phương án này?"
      />
    </Box>
  )
}
