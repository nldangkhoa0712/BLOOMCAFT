import { Button, Dialog, Field, Input, Portal, Text, Textarea, VStack } from '@chakra-ui/react'
import { useMemo, useState } from 'react'

import { AddressFieldsGroup } from '@/features/addresses/components/AddressFieldsGroup'
import { addressFieldNames } from '@/features/addresses/schemas/addressSchemas'
import {
  type EditableDeliveryOrder,
  type OrderDeliveryFormValues,
  buildDeliveryPayload,
  createOrderDeliverySchema,
  deliveryFormDefaults,
} from '@/features/admin/schemas/orderDeliverySchema'
import type { UpdateOrderDeliveryPayload } from '@/features/admin/types/adminOrder'
import { FormErrorAlert } from '@/features/identity/components/FormErrorAlert'
import { normalizeApiError } from '@/shared/api/errors'
import { FormProvider, useForm, zodResolver } from '@/shared/forms/schema'
import { formatDateOnly } from '@/shared/lib/formatDate'
import { PrimaryButton } from '@/shared/ui/PrimaryButton'

interface EditOrderDeliveryDialogProps {
  onClose: () => void
  /** Ném lỗi (đã chuẩn hoá hoặc chưa) khi server từ chối; hộp thoại hiển thị lỗi và giữ nguyên dữ liệu đã nhập. */
  onSubmit: (payload: UpdateOrderDeliveryPayload) => Promise<void>
  open: boolean
  order: EditableDeliveryOrder & { orderNumber: string }
}

const inputStyle = {
  bg: 'surface.card',
  borderColor: 'border.default',
  _focusVisible: { borderColor: 'primary.main', outlineColor: 'primary.main' },
  _invalid: { borderColor: 'primary.main' },
} as const

const FORM_ID = 'order-delivery-form'

export function EditOrderDeliveryDialog({ onClose, onSubmit, open, order }: EditOrderDeliveryDialogProps) {
  return (
    <Dialog.Root
      lazyMount
      onOpenChange={(event) => {
        if (!event.open) onClose()
      }}
      open={open}
      placement="center"
      scrollBehavior="inside"
      unmountOnExit
    >
      <Portal>
        <Dialog.Backdrop />
        <Dialog.Positioner>
          <Dialog.Content bg="surface.card" borderColor="border.default" borderWidth="1px" color="text.body">
            <EditOrderDeliveryBody onClose={onClose} onSubmit={onSubmit} order={order} />
          </Dialog.Content>
        </Dialog.Positioner>
      </Portal>
    </Dialog.Root>
  )
}

function EditOrderDeliveryBody({ onClose, onSubmit, order }: Omit<EditOrderDeliveryDialogProps, 'open'>) {
  const [formError, setFormError] = useState<string | null>(null)
  const schema = useMemo(() => createOrderDeliverySchema(order), [order])

  const form = useForm<OrderDeliveryFormValues>({
    defaultValues: deliveryFormDefaults(order),
    mode: 'onBlur',
    reValidateMode: 'onChange',
    resolver: zodResolver(schema),
  })
  const {
    clearErrors,
    formState: { errors, isSubmitting },
    handleSubmit,
    register,
    setError,
  } = form
  const { max, min } = order.deliveryDateRange

  const submit = async (values: OrderDeliveryFormValues) => {
    setFormError(null)

    const payload = buildDeliveryPayload(values, order)
    if (payload === null) {
      setFormError('Chưa có thay đổi nào. Hãy sửa địa chỉ hoặc ngày giao trước khi lưu.')
      return
    }

    try {
      await onSubmit(payload)
    } catch (error) {
      const apiError = normalizeApiError(error)
      let mapped = false

      for (const field of addressFieldNames) {
        const message = apiError.fieldIssues?.[field]
        if (message) {
          setError(`address.${field}`, { message, type: 'server' })
          mapped = true
        }
      }
      for (const field of ['deliveryDate', 'reason'] as const) {
        const message = apiError.fieldIssues?.[field]
        if (message) {
          setError(field, { message, type: 'server' })
          mapped = true
        }
      }
      if (!mapped) setFormError(apiError.message)
    }
  }

  return (
    <>
      <Dialog.Header>
        <Dialog.Title color="text.heading">Sửa địa chỉ / ngày giao đơn {order.orderNumber}</Dialog.Title>
      </Dialog.Header>
      <Dialog.Body>
        <FormProvider {...form}>
          <form id={FORM_ID} noValidate onSubmit={handleSubmit(submit)}>
            <VStack align="stretch" gap="4">
              <Text color="text.muted" fontSize="sm">
                Khách hàng sẽ thấy địa chỉ và ngày giao mới trong đơn của họ. Chỉ sửa được khi đơn chưa chuyển sang đang giao.
              </Text>
              {formError ? <FormErrorAlert message={formError} /> : null}

              <AddressFieldsGroup idPrefix="order-delivery" />

              <Field.Root invalid={Boolean(errors.deliveryDate)} required>
                <Field.Label color="text.body" fontWeight="semibold">
                  Ngày giao hàng <Field.RequiredIndicator />
                </Field.Label>
                <Input
                  {...register('deliveryDate', {
                    onChange: () => {
                      if (errors.deliveryDate?.type === 'server') clearErrors('deliveryDate')
                    },
                  })}
                  {...inputStyle}
                  aria-describedby="order-delivery-date-help"
                  id="order-delivery-date"
                  max={max}
                  min={min}
                  type="date"
                />
                {errors.deliveryDate ? (
                  <Field.ErrorText color="primary.main">{errors.deliveryDate.message}</Field.ErrorText>
                ) : null}
                <Field.HelperText color="text.muted" id="order-delivery-date-help">
                  Đổi ngày thì chọn từ {formatDateOnly(min)} đến {formatDateOnly(max)}. Giữ nguyên ngày hiện tại nếu chỉ sửa địa chỉ.
                </Field.HelperText>
              </Field.Root>

              <Field.Root invalid={Boolean(errors.reason)} required>
                <Field.Label color="text.body" fontWeight="semibold">
                  Lý do sửa <Field.RequiredIndicator />
                </Field.Label>
                <Textarea
                  {...register('reason', {
                    onChange: () => {
                      if (errors.reason?.type === 'server') clearErrors('reason')
                    },
                  })}
                  {...inputStyle}
                  aria-describedby="order-delivery-reason-help"
                  id="order-delivery-reason"
                  rows={3}
                />
                {errors.reason ? <Field.ErrorText color="primary.main">{errors.reason.message}</Field.ErrorText> : null}
                <Field.HelperText color="text.muted" id="order-delivery-reason-help">
                  Lý do được lưu vào lịch sử đơn của quản trị viên, khách không nhìn thấy.
                </Field.HelperText>
              </Field.Root>
            </VStack>
          </form>
        </FormProvider>
      </Dialog.Body>
      <Dialog.Footer gap="3">
        <Button borderColor="border.default" color="text.body" disabled={isSubmitting} onClick={onClose} variant="outline">
          Hủy
        </Button>
        <PrimaryButton form={FORM_ID} loading={isSubmitting} loadingText="Đang lưu…" type="submit">
          Lưu thay đổi
        </PrimaryButton>
      </Dialog.Footer>
    </>
  )
}
