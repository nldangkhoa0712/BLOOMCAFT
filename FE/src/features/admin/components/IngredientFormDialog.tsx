import { Button, Checkbox, Dialog, Field, Input, Portal, VStack } from '@chakra-ui/react'
import { useState } from 'react'

import { AdminSelect } from '@/features/admin/components/AdminSelect'
import {
  type IngredientFormValues,
  emptyIngredientForm,
  ingredientFormFields,
  ingredientFormSchema,
  ingredientToFormValues,
} from '@/features/admin/schemas/ingredientSchemas'
import type { Ingredient } from '@/features/admin/types/adminInventory'
import { ingredientTypeLabels, ingredientTypeValues } from '@/features/admin/utils/adminInventoryHelpers'
import { FormErrorAlert } from '@/features/identity/components/FormErrorAlert'
import { normalizeApiError } from '@/shared/api/errors'
import { useForm, zodResolver } from '@/shared/forms/schema'
import { PrimaryButton } from '@/shared/ui/PrimaryButton'

interface IngredientFormDialogProps {
  /** Nguyên liệu đang sửa; bỏ trống khi tạo mới. */
  ingredient?: Ingredient | undefined
  onClose: () => void
  onSubmit: (values: IngredientFormValues) => Promise<void>
  open: boolean
}

export function IngredientFormDialog({ ingredient, onClose, onSubmit, open }: IngredientFormDialogProps) {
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
            <IngredientFormBody ingredient={ingredient} onClose={onClose} onSubmit={onSubmit} />
          </Dialog.Content>
        </Dialog.Positioner>
      </Portal>
    </Dialog.Root>
  )
}

const inputStyle = {
  bg: 'surface.card',
  borderColor: 'border.default',
  _focusVisible: { borderColor: 'primary.main', outlineColor: 'primary.main' },
  _invalid: { borderColor: 'primary.main' },
} as const

function IngredientFormBody({ ingredient, onClose, onSubmit }: Omit<IngredientFormDialogProps, 'open'>) {
  const isEdit = Boolean(ingredient)
  const [formError, setFormError] = useState<string | null>(null)

  const {
    clearErrors,
    formState: { errors, isSubmitting },
    handleSubmit,
    register,
    setError,
    setValue,
    watch,
  } = useForm<IngredientFormValues>({
    defaultValues: ingredient ? ingredientToFormValues(ingredient) : emptyIngredientForm,
    mode: 'onBlur',
    reValidateMode: 'onChange',
    resolver: zodResolver(ingredientFormSchema),
  })
  const isActive = watch('isActive')

  /** Gõ lại thì xóa lỗi do server báo cho riêng ô đó. */
  const bind = (field: keyof IngredientFormValues) => {
    const registration = register(field)
    return {
      ...registration,
      onChange: (event: Parameters<typeof registration.onChange>[0]) => {
        setFormError(null)
        if (errors[field]?.type === 'server') clearErrors(field)
        return registration.onChange(event)
      },
    }
  }

  const submit = async (values: IngredientFormValues) => {
    setFormError(null)

    try {
      await onSubmit(values)
    } catch (error) {
      const apiError = normalizeApiError(error)
      let mapped = false
      for (const field of ingredientFormFields) {
        const message = apiError.fieldIssues?.[field]
        if (message) {
          setError(field, { message, type: 'server' })
          mapped = true
        }
      }
      // Trùng mã nguyên liệu gắn vào ô mã thay vì thông báo chung.
      if (apiError.code === 'INGREDIENT_CODE_EXISTS') {
        setError('code', { message: apiError.message, type: 'server' })
        mapped = true
      }
      if (!mapped) setFormError(apiError.message)
    }
  }

  return (
    <>
      <Dialog.Header>
        <Dialog.Title color="text.heading">{isEdit ? 'Sửa nguyên liệu' : 'Thêm nguyên liệu'}</Dialog.Title>
      </Dialog.Header>
      <Dialog.Body>
        <form id="ingredient-form" noValidate onSubmit={handleSubmit(submit)}>
          <VStack align="stretch" gap="4">
            {formError ? <FormErrorAlert message={formError} /> : null}

            <Field.Root invalid={Boolean(errors.code)} required>
              <Field.Label color="text.body" fontWeight="semibold">
                Mã nguyên liệu <Field.RequiredIndicator />
              </Field.Label>
              <Input
                {...bind('code')}
                {...inputStyle}
                aria-describedby="ingredient-code-help"
                bg={isEdit ? 'background.secondary' : 'surface.card'}
                readOnly={isEdit}
              />
              {errors.code ? <Field.ErrorText color="primary.main">{errors.code.message}</Field.ErrorText> : null}
              <Field.HelperText color="text.muted" id="ingredient-code-help">
                {isEdit ? 'Mã không đổi được sau khi tạo.' : 'Ví dụ HONG-DO. Chỉ gồm chữ, số, dấu chấm, gạch dưới, gạch ngang.'}
              </Field.HelperText>
            </Field.Root>

            <Field.Root invalid={Boolean(errors.name)} required>
              <Field.Label color="text.body" fontWeight="semibold">
                Tên nguyên liệu <Field.RequiredIndicator />
              </Field.Label>
              <Input {...bind('name')} {...inputStyle} />
              {errors.name ? <Field.ErrorText color="primary.main">{errors.name.message}</Field.ErrorText> : null}
            </Field.Root>

            <Field.Root invalid={Boolean(errors.ingredientType)} required>
              <Field.Label color="text.body" fontWeight="semibold">
                Loại <Field.RequiredIndicator />
              </Field.Label>
              <AdminSelect {...bind('ingredientType')}>
                {ingredientTypeValues.map((type) => (
                  <option key={type} value={type}>
                    {ingredientTypeLabels[type]}
                  </option>
                ))}
              </AdminSelect>
            </Field.Root>

            <Field.Root invalid={Boolean(errors.unit)} required>
              <Field.Label color="text.body" fontWeight="semibold">
                Đơn vị tính <Field.RequiredIndicator />
              </Field.Label>
              <Input {...bind('unit')} {...inputStyle} placeholder="cành, mét, cái…" />
              {errors.unit ? <Field.ErrorText color="primary.main">{errors.unit.message}</Field.ErrorText> : null}
            </Field.Root>

            <Field.Root invalid={Boolean(errors.unitCost)} required>
              <Field.Label color="text.body" fontWeight="semibold">
                Đơn giá (VND / đơn vị) <Field.RequiredIndicator />
              </Field.Label>
              <Input {...bind('unitCost')} {...inputStyle} inputMode="decimal" />
              {errors.unitCost ? (
                <Field.ErrorText color="primary.main">{errors.unitCost.message}</Field.ErrorText>
              ) : null}
            </Field.Root>

            <Field.Root invalid={Boolean(errors.color)}>
              <Field.Label color="text.body" fontWeight="semibold">
                Màu sắc <Field.RequiredIndicator fallback="(không bắt buộc)" />
              </Field.Label>
              <Input {...bind('color')} {...inputStyle} placeholder="Đỏ, hồng pastel…" />
              {errors.color ? <Field.ErrorText color="primary.main">{errors.color.message}</Field.ErrorText> : null}
            </Field.Root>

            <Checkbox.Root
              checked={isActive}
              onCheckedChange={(event) => setValue('isActive', event.checked === true, { shouldDirty: true })}
            >
              <Checkbox.HiddenInput />
              <Checkbox.Control
                borderColor="border.default"
                color="primary.onSoft"
                _checked={{ bg: 'primary.soft', borderColor: 'primary.main' }}
              >
                <Checkbox.Indicator />
              </Checkbox.Control>
              <Checkbox.Label color="text.body">Đang sử dụng (bỏ chọn để ngừng dùng nguyên liệu này)</Checkbox.Label>
            </Checkbox.Root>
          </VStack>
        </form>
      </Dialog.Body>
      <Dialog.Footer gap="3">
        <Button borderColor="border.default" color="text.body" disabled={isSubmitting} onClick={onClose} variant="outline">
          Hủy
        </Button>
        <PrimaryButton form="ingredient-form" loading={isSubmitting} loadingText="Đang lưu…" type="submit">
          {isEdit ? 'Lưu thay đổi' : 'Tạo nguyên liệu'}
        </PrimaryButton>
      </Dialog.Footer>
    </>
  )
}
