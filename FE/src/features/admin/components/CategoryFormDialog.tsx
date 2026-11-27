import { Button, Checkbox, Dialog, Field, Input, Portal, Textarea, VStack } from '@chakra-ui/react'
import { useRef, useState } from 'react'

import { AdminSelect } from '@/features/admin/components/AdminSelect'
import { type CategoryFormValues, categoryFormSchema } from '@/features/admin/schemas/adminSchemas'
import type { AdminCategory } from '@/features/admin/types/admin'
import { mapAdminFormError, slugify } from '@/features/admin/utils/adminHelpers'
import { FormErrorAlert } from '@/features/identity/components/FormErrorAlert'
import { normalizeApiError } from '@/shared/api/errors'
import { useForm, zodResolver } from '@/shared/forms/schema'
import { PrimaryButton } from '@/shared/ui/PrimaryButton'

const formFields = ['name', 'slug', 'description', 'parentId', 'isActive'] as const

interface CategoryFormDialogProps {
  /** Danh mục đang sửa; bỏ trống khi tạo mới. */
  category?: AdminCategory | undefined
  categories: AdminCategory[]
  onClose: () => void
  onSubmit: (values: CategoryFormValues) => Promise<void>
  open: boolean
}

export function CategoryFormDialog({ category, categories, onClose, onSubmit, open }: CategoryFormDialogProps) {
  return (
    <Dialog.Root
      lazyMount
      onOpenChange={(event) => {
        if (!event.open) onClose()
      }}
      open={open}
      placement="center"
      unmountOnExit
    >
      <Portal>
        <Dialog.Backdrop />
        <Dialog.Positioner>
          <Dialog.Content bg="surface.card" borderColor="border.default" borderWidth="1px" color="text.body">
            <CategoryFormBody
              categories={categories}
              category={category}
              onClose={onClose}
              onSubmit={onSubmit}
            />
          </Dialog.Content>
        </Dialog.Positioner>
      </Portal>
    </Dialog.Root>
  )
}

function CategoryFormBody({
  categories,
  category,
  onClose,
  onSubmit,
}: Omit<CategoryFormDialogProps, 'open'>) {
  const isEdit = Boolean(category)
  const [formError, setFormError] = useState<string | null>(null)
  const slugTouched = useRef(isEdit)

  const {
    clearErrors,
    formState: { errors, isSubmitting },
    handleSubmit,
    register,
    setError,
    setValue,
    watch,
  } = useForm<CategoryFormValues>({
    defaultValues: {
      description: category?.description ?? '',
      isActive: category?.isActive ?? true,
      name: category?.name ?? '',
      parentId: category?.parentId ?? '',
      slug: category?.slug ?? '',
    },
    mode: 'onBlur',
    reValidateMode: 'onChange',
    resolver: zodResolver(categoryFormSchema),
  })

  const nameRegistration = register('name')
  const slugRegistration = register('slug')
  const isActive = watch('isActive')
  const parentOptions = categories.filter((item) => item.id !== category?.id)

  const submit = async (values: CategoryFormValues) => {
    setFormError(null)

    try {
      await onSubmit(values)
    } catch (error) {
      const mapped = mapAdminFormError(normalizeApiError(error), formFields)
      for (const [field, message] of Object.entries(mapped.fieldErrors)) {
        setError(field as keyof CategoryFormValues, { message, type: 'server' })
      }
      if (mapped.formError) setFormError(mapped.formError)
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
        <Dialog.Title color="text.heading">{isEdit ? 'Sửa danh mục' : 'Thêm danh mục'}</Dialog.Title>
      </Dialog.Header>
      <Dialog.Body>
        <form id="category-form" noValidate onSubmit={handleSubmit(submit)}>
          <VStack align="stretch" gap="4">
            {formError ? <FormErrorAlert message={formError} /> : null}

            <Field.Root invalid={Boolean(errors.name)} required>
              <Field.Label color="text.body" fontWeight="semibold">
                Tên danh mục <Field.RequiredIndicator />
              </Field.Label>
              <Input
                {...nameRegistration}
                {...inputStyle}
                onChange={(event) => {
                  setFormError(null)
                  if (errors.name?.type === 'server') clearErrors('name')
                  void nameRegistration.onChange(event)
                  if (!slugTouched.current) setValue('slug', slugify(event.target.value))
                }}
              />
              {errors.name ? <Field.ErrorText color="primary.main">{errors.name.message}</Field.ErrorText> : null}
            </Field.Root>

            <Field.Root invalid={Boolean(errors.slug)} required>
              <Field.Label color="text.body" fontWeight="semibold">
                Slug (đường dẫn) <Field.RequiredIndicator />
              </Field.Label>
              <Input
                {...slugRegistration}
                {...inputStyle}
                onChange={(event) => {
                  slugTouched.current = true
                  setFormError(null)
                  if (errors.slug?.type === 'server') clearErrors('slug')
                  void slugRegistration.onChange(event)
                }}
              />
              {errors.slug ? <Field.ErrorText color="primary.main">{errors.slug.message}</Field.ErrorText> : null}
            </Field.Root>

            <Field.Root invalid={Boolean(errors.parentId)}>
              <Field.Label color="text.body" fontWeight="semibold">
                Danh mục cha
              </Field.Label>
              <AdminSelect
                {...register('parentId')}
                onChange={(event) => {
                  setFormError(null)
                  void register('parentId').onChange(event)
                }}
              >
                <option value="">Không có (danh mục gốc)</option>
                {parentOptions.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                    {item.isActive ? '' : ' (đã ẩn)'}
                  </option>
                ))}
              </AdminSelect>
              {errors.parentId ? (
                <Field.ErrorText color="primary.main">{errors.parentId.message}</Field.ErrorText>
              ) : null}
            </Field.Root>

            <Field.Root invalid={Boolean(errors.description)}>
              <Field.Label color="text.body" fontWeight="semibold">
                Mô tả
              </Field.Label>
              <Textarea {...register('description')} {...inputStyle} rows={3} />
              {errors.description ? (
                <Field.ErrorText color="primary.main">{errors.description.message}</Field.ErrorText>
              ) : null}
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
              <Checkbox.Label color="text.body">Hiển thị danh mục trên cửa hàng</Checkbox.Label>
            </Checkbox.Root>
          </VStack>
        </form>
      </Dialog.Body>
      <Dialog.Footer gap="3">
        <Button
          borderColor="border.default"
          color="text.body"
          disabled={isSubmitting}
          onClick={onClose}
          variant="outline"
        >
          Hủy
        </Button>
        <PrimaryButton form="category-form" loading={isSubmitting} loadingText="Đang lưu…" type="submit">
          {isEdit ? 'Lưu thay đổi' : 'Tạo danh mục'}
        </PrimaryButton>
      </Dialog.Footer>
    </>
  )
}
