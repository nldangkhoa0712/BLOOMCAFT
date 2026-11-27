import { Box, Button, Checkbox, Field, HStack, Input, Text, Textarea, VStack } from '@chakra-ui/react'
import { useRef, useState } from 'react'
import { Link } from 'react-router-dom'

import { AdminSelect } from '@/features/admin/components/AdminSelect'
import {
  type ProductFormValues,
  productFormSchema,
  productStatusValues,
} from '@/features/admin/schemas/adminSchemas'
import type { AdminCategory } from '@/features/admin/types/admin'
import { mapAdminFormError, productStatusLabels, slugify } from '@/features/admin/utils/adminHelpers'
import { FormErrorAlert } from '@/features/identity/components/FormErrorAlert'
import { normalizeApiError } from '@/shared/api/errors'
import { useForm, zodResolver } from '@/shared/forms/schema'
import { PrimaryButton } from '@/shared/ui/PrimaryButton'

const formFields = ['sku', 'name', 'slug', 'description', 'price', 'status', 'categoryIds'] as const

interface ProductFormProps {
  categories: AdminCategory[]
  defaultValues: ProductFormValues
  mode: 'create' | 'edit'
  onSubmit: (values: ProductFormValues) => Promise<void>
}

export function ProductForm({ categories, defaultValues, mode, onSubmit }: ProductFormProps) {
  const [formError, setFormError] = useState<string | null>(null)
  const [showSuccess, setShowSuccess] = useState(false)
  // Ở chế độ sửa, slug đã tồn tại nên không tự sinh lại theo tên.
  const slugTouched = useRef(mode === 'edit')

  const {
    clearErrors,
    formState: { errors, isDirty, isSubmitting },
    handleSubmit,
    register,
    reset,
    setError,
    setValue,
    watch,
  } = useForm<ProductFormValues>({
    defaultValues,
    mode: 'onBlur',
    reValidateMode: 'onChange',
    resolver: zodResolver(productFormSchema),
  })

  const nameRegistration = register('name')
  const slugRegistration = register('slug')
  const selectedCategoryIds = watch('categoryIds')

  function clearServerError(field: keyof ProductFormValues) {
    setFormError(null)
    setShowSuccess(false)
    if (errors[field]?.type === 'server') clearErrors(field)
  }

  function toggleCategory(id: string, checked: boolean) {
    const next = checked
      ? [...selectedCategoryIds, id]
      : selectedCategoryIds.filter((current) => current !== id)
    setValue('categoryIds', next, { shouldDirty: true })
    setShowSuccess(false)
  }

  const submit = async (values: ProductFormValues) => {
    setFormError(null)
    setShowSuccess(false)

    try {
      await onSubmit(values)
      reset(values)
      setShowSuccess(true)
    } catch (error) {
      const mapped = mapAdminFormError(normalizeApiError(error), formFields)
      for (const [field, message] of Object.entries(mapped.fieldErrors)) {
        setError(field as keyof ProductFormValues, { message, type: 'server' })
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
    <form noValidate onSubmit={handleSubmit(submit)}>
      <VStack align="stretch" gap="5">
        {formError ? <FormErrorAlert message={formError} /> : null}
        {showSuccess ? (
          <Text
            aria-live="polite"
            bg="accent.sage"
            borderRadius="lg"
            color="accent.onSage"
            fontSize="sm"
            p="3"
            role="status"
          >
            Đã lưu thông tin sản phẩm.
          </Text>
        ) : null}

        <Box display="grid" gap="5" gridTemplateColumns={{ base: '1fr', md: 'repeat(2, minmax(0, 1fr))' }}>
          <Field.Root invalid={Boolean(errors.name)} required>
            <Field.Label color="text.body" fontWeight="semibold">
              Tên sản phẩm <Field.RequiredIndicator />
            </Field.Label>
            <Input
              {...nameRegistration}
              {...inputStyle}
              onChange={(event) => {
                clearServerError('name')
                void nameRegistration.onChange(event)
                if (!slugTouched.current) {
                  setValue('slug', slugify(event.target.value), { shouldDirty: true })
                }
              }}
            />
            {errors.name ? <Field.ErrorText color="primary.main">{errors.name.message}</Field.ErrorText> : null}
          </Field.Root>

          <Field.Root invalid={Boolean(errors.sku)} required>
            <Field.Label color="text.body" fontWeight="semibold">
              SKU <Field.RequiredIndicator />
            </Field.Label>
            <Input
              {...register('sku')}
              {...inputStyle}
              onChange={(event) => {
                clearServerError('sku')
                void register('sku').onChange(event)
              }}
            />
            {errors.sku ? <Field.ErrorText color="primary.main">{errors.sku.message}</Field.ErrorText> : null}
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
                clearServerError('slug')
                void slugRegistration.onChange(event)
              }}
            />
            <Field.HelperText color="text.muted">Tự tạo từ tên, có thể chỉnh sửa.</Field.HelperText>
            {errors.slug ? <Field.ErrorText color="primary.main">{errors.slug.message}</Field.ErrorText> : null}
          </Field.Root>

          <Field.Root invalid={Boolean(errors.price)} required>
            <Field.Label color="text.body" fontWeight="semibold">
              Giá bán (VND) <Field.RequiredIndicator />
            </Field.Label>
            <Input
              {...register('price')}
              {...inputStyle}
              inputMode="decimal"
              onChange={(event) => {
                clearServerError('price')
                void register('price').onChange(event)
              }}
              placeholder="350000"
            />
            {errors.price ? <Field.ErrorText color="primary.main">{errors.price.message}</Field.ErrorText> : null}
          </Field.Root>

          <Field.Root invalid={Boolean(errors.status)}>
            <Field.Label color="text.body" fontWeight="semibold">
              Trạng thái
            </Field.Label>
            <AdminSelect {...register('status')}>
              {productStatusValues.map((status) => (
                <option key={status} value={status}>
                  {productStatusLabels[status]}
                </option>
              ))}
            </AdminSelect>
            <Field.HelperText color="text.muted">Chỉ sản phẩm “Đang bán” hiển thị trên cửa hàng.</Field.HelperText>
          </Field.Root>
        </Box>

        <Field.Root invalid={Boolean(errors.description)}>
          <Field.Label color="text.body" fontWeight="semibold">
            Mô tả
          </Field.Label>
          <Textarea
            {...register('description')}
            {...inputStyle}
            onChange={(event) => {
              clearServerError('description')
              void register('description').onChange(event)
            }}
            rows={5}
          />
          {errors.description ? (
            <Field.ErrorText color="primary.main">{errors.description.message}</Field.ErrorText>
          ) : null}
        </Field.Root>

        <Box as="fieldset" borderColor="border.default" borderRadius="lg" borderWidth="1px" p="4">
          <Text as="legend" color="text.body" fontWeight="semibold" px="2">
            Danh mục
          </Text>
          {categories.length === 0 ? (
            <Text color="text.muted" fontSize="sm">
              Chưa có danh mục nào. Hãy tạo danh mục trước ở mục “Danh mục”.
            </Text>
          ) : (
            <Box
              display="grid"
              gap="2"
              gridTemplateColumns={{ base: '1fr', sm: 'repeat(2, minmax(0, 1fr))', lg: 'repeat(3, minmax(0, 1fr))' }}
              maxH="14rem"
              overflowY="auto"
            >
              {categories.map((category) => (
                <Checkbox.Root
                  checked={selectedCategoryIds.includes(category.id)}
                  key={category.id}
                  onCheckedChange={(event) => toggleCategory(category.id, event.checked === true)}
                >
                  <Checkbox.HiddenInput />
                  <Checkbox.Control
                    borderColor="border.default"
                    color="primary.onSoft"
                    _checked={{ bg: 'primary.soft', borderColor: 'primary.main' }}
                  >
                    <Checkbox.Indicator />
                  </Checkbox.Control>
                  <Checkbox.Label color="text.body">
                    {category.name}
                    {category.isActive ? '' : ' (đã ẩn)'}
                  </Checkbox.Label>
                </Checkbox.Root>
              ))}
            </Box>
          )}
        </Box>

        <HStack gap="3" justify="flex-end" pt="2">
          <Button asChild borderColor="border.default" color="text.body" variant="outline">
            <Link to="/admin/products">Quay lại danh sách</Link>
          </Button>
          <PrimaryButton
            disabled={(mode === 'edit' && !isDirty) || isSubmitting}
            loading={isSubmitting}
            loadingText="Đang lưu…"
            type="submit"
          >
            {mode === 'create' ? 'Tạo sản phẩm' : 'Lưu thay đổi'}
          </PrimaryButton>
        </HStack>
      </VStack>
    </form>
  )
}
