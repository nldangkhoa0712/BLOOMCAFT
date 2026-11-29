import { Button, Dialog, Field, Portal, Text, Textarea } from '@chakra-ui/react'
import { useState } from 'react'

import { PrimaryButton } from '@/shared/ui/PrimaryButton'

const MAX_REASON_LENGTH = 500

interface CancelOrderDialogProps {
  loading?: boolean
  onCancel: () => void
  onConfirm: (reason: string) => void
  open: boolean
  orderNumber: string
}

export function CancelOrderDialog({ loading = false, onCancel, onConfirm, open, orderNumber }: CancelOrderDialogProps) {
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
            <CancelOrderBody loading={loading} onCancel={onCancel} onConfirm={onConfirm} orderNumber={orderNumber} />
          </Dialog.Content>
        </Dialog.Positioner>
      </Portal>
    </Dialog.Root>
  )
}

function CancelOrderBody({ loading, onCancel, onConfirm, orderNumber }: Omit<CancelOrderDialogProps, 'open'>) {
  const [reason, setReason] = useState('')
  const [touched, setTouched] = useState(false)

  const trimmed = reason.trim()
  const error =
    trimmed === ''
      ? 'Vui lòng nhập lý do huỷ đơn'
      : trimmed.length > MAX_REASON_LENGTH
        ? `Lý do không được vượt quá ${MAX_REASON_LENGTH} ký tự`
        : null

  return (
    <>
      <Dialog.Header>
        <Dialog.Title color="text.heading">Huỷ đơn hàng {orderNumber}?</Dialog.Title>
      </Dialog.Header>
      <Dialog.Body>
        <Text color="text.body" mb="4">
          Số lượng sản phẩm đã giữ sẽ được trả lại kho. Bạn không thể hoàn tác thao tác này.
        </Text>
        <Field.Root invalid={touched && error !== null} required>
          <Field.Label color="text.body" fontWeight="semibold">
            Lý do huỷ <Field.RequiredIndicator />
          </Field.Label>
          <Textarea
            bg="surface.card"
            borderColor="border.default"
            id="cancel-order-reason"
            onBlur={() => setTouched(true)}
            onChange={(event) => setReason(event.target.value)}
            rows={3}
            value={reason}
            _focusVisible={{ borderColor: 'primary.main', outlineColor: 'primary.main' }}
            _invalid={{ borderColor: 'primary.main' }}
          />
          {touched && error ? <Field.ErrorText color="primary.main">{error}</Field.ErrorText> : null}
        </Field.Root>
      </Dialog.Body>
      <Dialog.Footer gap="3">
        <Button borderColor="border.default" color="text.body" disabled={loading} onClick={onCancel} variant="outline">
          Không huỷ
        </Button>
        <PrimaryButton
          loading={loading}
          loadingText="Đang xử lý…"
          onClick={() => {
            setTouched(true)
            if (error === null) onConfirm(trimmed)
          }}
        >
          Huỷ đơn hàng
        </PrimaryButton>
      </Dialog.Footer>
    </>
  )
}
