import { Button, Dialog, Field, Input, Portal, Text, Textarea, VStack } from '@chakra-ui/react'
import { useMemo, useState } from 'react'

import { formatQuantity, parseQuantityInput } from '@/features/admin/utils/adminInventoryHelpers'
import { FormErrorAlert } from '@/features/identity/components/FormErrorAlert'
import { normalizeApiError } from '@/shared/api/errors'
import { useForm, z, zodResolver } from '@/shared/forms/schema'
import { PrimaryButton } from '@/shared/ui/PrimaryButton'

export type StockActionMode = 'adjust' | 'receive'

export interface StockActionValues {
  note: string
  quantity: number
}

interface StockActionDialogProps {
  /** `true` cho nguyên liệu (cho phép tối đa 3 chữ số thập phân); `false` cho thành phẩm (số nguyên). */
  decimal: boolean
  mode: StockActionMode
  onClose: () => void
  onHandQty: number | string
  onSubmit: (values: StockActionValues) => Promise<void>
  open: boolean
  reservedQty: number | string
  /** Tên sản phẩm hoặc nguyên liệu đang thao tác. */
  subject: string
  unitLabel: string
}

export function StockActionDialog(props: StockActionDialogProps) {
  return (
    <Dialog.Root
      lazyMount
      onOpenChange={(event) => {
        if (!event.open) props.onClose()
      }}
      open={props.open}
      placement="center"
      unmountOnExit
    >
      <Portal>
        <Dialog.Backdrop />
        <Dialog.Positioner>
          <Dialog.Content bg="surface.card" borderColor="border.default" borderWidth="1px" color="text.body">
            <StockActionBody {...props} />
          </Dialog.Content>
        </Dialog.Positioner>
      </Portal>
    </Dialog.Root>
  )
}

function StockActionBody({
  decimal,
  mode,
  onClose,
  onHandQty,
  onSubmit,
  reservedQty,
  subject,
  unitLabel,
}: Omit<StockActionDialogProps, 'open'>) {
  const [formError, setFormError] = useState<string | null>(null)
  const isReceive = mode === 'receive'
  const onHand = Number(onHandQty)
  const reserved = Number(reservedQty)

  const schema = useMemo(
    () =>
      z
        .object({ note: z.string().trim().max(500, 'Ghi chú không được vượt quá 500 ký tự'), quantity: z.string() })
        .superRefine((values, context) => {
          const quantity = parseQuantityInput(values.quantity, decimal)

          if (quantity === null) {
            context.addIssue({
              code: 'custom',
              message: decimal ? 'Nhập số hợp lệ (tối đa 3 chữ số thập phân)' : 'Nhập số nguyên không âm',
              path: ['quantity'],
            })
          } else if (isReceive && quantity <= 0) {
            context.addIssue({ code: 'custom', message: 'Số lượng nhập phải lớn hơn 0', path: ['quantity'] })
          } else if (!isReceive && quantity < reserved) {
            context.addIssue({
              code: 'custom',
              message: `Tồn thực tế không được thấp hơn ${formatQuantity(reserved)} đang được giữ chỗ cho đơn hàng`,
              path: ['quantity'],
            })
          } else if (!isReceive && quantity === onHand) {
            context.addIssue({ code: 'custom', message: 'Số lượng mới đang bằng tồn hiện tại', path: ['quantity'] })
          }

          if (!isReceive && values.note.trim() === '') {
            context.addIssue({ code: 'custom', message: 'Vui lòng nhập lý do kiểm kê', path: ['note'] })
          }
        }),
    [decimal, isReceive, onHand, reserved],
  )

  type Values = z.infer<typeof schema>

  const {
    clearErrors,
    formState: { errors, isSubmitting },
    handleSubmit,
    register,
    setError,
    watch,
  } = useForm<Values>({
    // Kiểm kê điền sẵn tồn hiện tại để người dùng sửa thành số đếm được.
    defaultValues: { note: '', quantity: isReceive ? '' : String(onHand) },
    mode: 'onBlur',
    reValidateMode: 'onChange',
    resolver: zodResolver(schema),
  })

  const typed = parseQuantityInput(watch('quantity'), decimal)
  const preview =
    typed === null ? null : isReceive ? onHand + typed : typed

  const submit = async (values: Values) => {
    setFormError(null)
    const quantity = parseQuantityInput(values.quantity, decimal)
    if (quantity === null) return

    try {
      await onSubmit({ note: values.note.trim(), quantity })
    } catch (error) {
      const apiError = normalizeApiError(error)
      const quantityIssue = apiError.fieldIssues?.quantity ?? apiError.fieldIssues?.newOnHandQty
      const noteIssue = apiError.fieldIssues?.note
      if (quantityIssue) setError('quantity', { message: quantityIssue, type: 'server' })
      if (noteIssue) setError('note', { message: noteIssue, type: 'server' })
      if (!quantityIssue && !noteIssue) setFormError(apiError.message)
    }
  }

  const inputStyle = {
    bg: 'surface.card',
    borderColor: 'border.default',
    _focusVisible: { borderColor: 'primary.main', outlineColor: 'primary.main' },
    _invalid: { borderColor: 'primary.main' },
  } as const

  return (
    <>
      <Dialog.Header>
        <Dialog.Title color="text.heading">{isReceive ? 'Nhập kho' : 'Kiểm kê (điều chỉnh tồn)'}</Dialog.Title>
      </Dialog.Header>
      <Dialog.Body>
        <form id="stock-action-form" noValidate onSubmit={handleSubmit(submit)}>
          <VStack align="stretch" gap="4">
            {formError ? <FormErrorAlert message={formError} /> : null}

            <Text color="text.body">
              <strong>{subject}</strong>
              <br />
              <Text as="span" color="text.muted" fontSize="sm">
                Tồn thực tế {formatQuantity(onHandQty)} · Đang giữ chỗ {formatQuantity(reservedQty)} {unitLabel}
              </Text>
            </Text>

            <Field.Root invalid={Boolean(errors.quantity)} required>
              <Field.Label color="text.body" fontWeight="semibold">
                {isReceive ? `Số lượng nhập (${unitLabel})` : `Tồn thực tế mới (${unitLabel})`}{' '}
                <Field.RequiredIndicator />
              </Field.Label>
              <Input
                {...register('quantity')}
                {...inputStyle}
                inputMode={decimal ? 'decimal' : 'numeric'}
                onChange={(event) => {
                  setFormError(null)
                  if (errors.quantity?.type === 'server') clearErrors('quantity')
                  void register('quantity').onChange(event)
                }}
              />
              {errors.quantity ? <Field.ErrorText color="primary.main">{errors.quantity.message}</Field.ErrorText> : null}
              {preview !== null ? (
                <Field.HelperText aria-live="polite" color="text.muted">
                  {isReceive ? 'Tồn thực tế sau khi nhập' : 'Chênh lệch so với hiện tại'}:{' '}
                  {isReceive
                    ? `${formatQuantity(preview)} ${unitLabel}`
                    : `${preview - onHand > 0 ? '+' : ''}${formatQuantity(Math.round((preview - onHand) * 1000) / 1000)} ${unitLabel}`}
                </Field.HelperText>
              ) : null}
            </Field.Root>

            <Field.Root invalid={Boolean(errors.note)} required={!isReceive}>
              <Field.Label color="text.body" fontWeight="semibold">
                {isReceive ? 'Ghi chú' : 'Lý do kiểm kê'}{' '}
                <Field.RequiredIndicator fallback={isReceive ? '(không bắt buộc)' : undefined} />
              </Field.Label>
              <Textarea {...register('note')} {...inputStyle} rows={3} />
              {errors.note ? <Field.ErrorText color="primary.main">{errors.note.message}</Field.ErrorText> : null}
            </Field.Root>
          </VStack>
        </form>
      </Dialog.Body>
      <Dialog.Footer gap="3">
        <Button borderColor="border.default" color="text.body" disabled={isSubmitting} onClick={onClose} variant="outline">
          Hủy
        </Button>
        <PrimaryButton form="stock-action-form" loading={isSubmitting} loadingText="Đang lưu…" type="submit">
          {isReceive ? 'Nhập kho' : 'Lưu kiểm kê'}
        </PrimaryButton>
      </Dialog.Footer>
    </>
  )
}
