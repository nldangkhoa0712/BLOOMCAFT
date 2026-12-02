import { Button, Dialog, Field, Portal, Text, Textarea } from '@chakra-ui/react'
import { useState } from 'react'

import { formatVnd } from '@/shared/lib/formatPrice'
import { PrimaryButton } from '@/shared/ui/PrimaryButton'

const MAX_REASON_LENGTH = 500

interface RefundOrderDialogProps {
  loading?: boolean
  onCancel: () => void
  /** `reason` là chuỗi đã cắt khoảng trắng; rỗng nghĩa là không nhập. */
  onConfirm: (reason: string) => void
  open: boolean
  orderNumber: string
  totalAmount: string
}

/** Admin xác nhận đã chuyển tiền hoàn cho khách (hoàn thủ công ngoài hệ thống). */
export function RefundOrderDialog({ loading = false, onCancel, onConfirm, open, orderNumber, totalAmount }: RefundOrderDialogProps) {
  return (
    <Dialog.Root
      lazyMount
      onOpenChange={(event) => {
        if (!event.open && !loading) onCancel()
      }}
      open={open}
      placement="center"
      role="alertdialog"
      unmountOnExit
    >
      <Portal>
        <Dialog.Backdrop />
        <Dialog.Positioner>
          <Dialog.Content bg="surface.card" borderColor="border.default" borderWidth="1px" color="text.body">
            <RefundBody
              loading={loading}
              onCancel={onCancel}
              onConfirm={onConfirm}
              orderNumber={orderNumber}
              totalAmount={totalAmount}
            />
          </Dialog.Content>
        </Dialog.Positioner>
      </Portal>
    </Dialog.Root>
  )
}

function RefundBody({ loading, onCancel, onConfirm, orderNumber, totalAmount }: Omit<RefundOrderDialogProps, 'open'>) {
  const [reason, setReason] = useState('')
  const trimmed = reason.trim()
  const tooLong = trimmed.length > MAX_REASON_LENGTH

  return (
    <>
      <Dialog.Header>
        <Dialog.Title color="text.heading">Xác nhận đã hoàn tiền đơn {orderNumber}?</Dialog.Title>
      </Dialog.Header>
      <Dialog.Body>
        <Text color="text.body" mb="4">
          Hãy chuyển {formatVnd(totalAmount)} về cho khách (qua cổng VNPay hoặc chuyển khoản) trước, rồi mới xác nhận.
          Đơn sẽ được ghi nhận là Đã hoàn tiền và không thể hoàn tác.
        </Text>
        <Field.Root invalid={tooLong}>
          <Field.Label color="text.body" fontWeight="semibold">
            Ghi chú hoàn tiền <Field.RequiredIndicator fallback="(không bắt buộc)" />
          </Field.Label>
          <Textarea
            bg="surface.card"
            borderColor="border.default"
            id="refund-order-reason"
            onChange={(event) => setReason(event.target.value)}
            placeholder="Ví dụ: mã giao dịch hoàn, hình thức hoàn"
            rows={3}
            value={reason}
            _focusVisible={{ borderColor: 'primary.main', outlineColor: 'primary.main' }}
            _invalid={{ borderColor: 'primary.main' }}
          />
          {tooLong ? (
            <Field.ErrorText color="primary.main">Ghi chú không được vượt quá {MAX_REASON_LENGTH} ký tự</Field.ErrorText>
          ) : null}
        </Field.Root>
      </Dialog.Body>
      <Dialog.Footer gap="3">
        <Button borderColor="border.default" color="text.body" disabled={loading} onClick={onCancel} variant="outline">
          Chưa hoàn
        </Button>
        <PrimaryButton
          disabled={tooLong}
          loading={loading}
          loadingText="Đang xử lý…"
          onClick={() => onConfirm(trimmed)}
        >
          Đã hoàn tiền
        </PrimaryButton>
      </Dialog.Footer>
    </>
  )
}
