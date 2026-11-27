import { Button, Dialog, Portal } from '@chakra-ui/react'
import type { ReactNode } from 'react'

import { PrimaryButton } from '@/shared/ui/PrimaryButton'

interface ConfirmDialogProps {
  confirmLabel: string
  description: ReactNode
  loading?: boolean
  onCancel: () => void
  onConfirm: () => void
  open: boolean
  title: string
}

export function ConfirmDialog({
  confirmLabel,
  description,
  loading = false,
  onCancel,
  onConfirm,
  open,
  title,
}: ConfirmDialogProps) {
  return (
    <Dialog.Root
      lazyMount
      onOpenChange={(event) => {
        if (!event.open && !loading) onCancel()
      }}
      open={open}
      placement="center"
      role="alertdialog"
    >
      <Portal>
        <Dialog.Backdrop />
        <Dialog.Positioner>
          <Dialog.Content bg="surface.card" borderColor="border.default" borderWidth="1px" color="text.body">
            <Dialog.Header>
              <Dialog.Title color="text.heading">{title}</Dialog.Title>
            </Dialog.Header>
            <Dialog.Body color="text.body">{description}</Dialog.Body>
            <Dialog.Footer gap="3">
              <Button
                borderColor="border.default"
                color="text.body"
                disabled={loading}
                onClick={onCancel}
                variant="outline"
              >
                Hủy
              </Button>
              <PrimaryButton loading={loading} loadingText="Đang xử lý…" onClick={onConfirm}>
                {confirmLabel}
              </PrimaryButton>
            </Dialog.Footer>
          </Dialog.Content>
        </Dialog.Positioner>
      </Portal>
    </Dialog.Root>
  )
}
