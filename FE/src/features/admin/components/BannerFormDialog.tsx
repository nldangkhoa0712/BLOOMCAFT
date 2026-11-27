import { Box, Button, Checkbox, Dialog, Field, Input, Portal, Text, Textarea, VStack } from '@chakra-ui/react'
import { ImagePlus } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react'

import { type BannerFormValues, bannerFormSchema } from '@/features/admin/schemas/bannerSchemas'
import { ACCEPTED_IMAGE_TYPES, mapAdminFormError, validateImageFile } from '@/features/admin/utils/adminHelpers'
import type { AdminBanner } from '@/features/banners/types/banner'
import { optimizeBannerImage } from '@/features/banners/utils/bannerImage'
import { FormErrorAlert } from '@/features/identity/components/FormErrorAlert'
import { normalizeApiError } from '@/shared/api/errors'
import { useForm, zodResolver } from '@/shared/forms/schema'
import { PrimaryButton } from '@/shared/ui/PrimaryButton'

const formFields = ['title', 'subtitle', 'isActive'] as const

interface BannerFormDialogProps {
  /** Banner đang sửa; bỏ trống khi tạo mới. */
  banner?: AdminBanner | undefined
  onClose: () => void
  /** `file` là ảnh mới được chọn; khi sửa, `null` nghĩa là giữ nguyên ảnh hiện tại. */
  onSubmit: (values: BannerFormValues, file: File | null) => Promise<void>
  open: boolean
}

export function BannerFormDialog({ banner, onClose, onSubmit, open }: BannerFormDialogProps) {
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
            <BannerFormBody banner={banner} onClose={onClose} onSubmit={onSubmit} />
          </Dialog.Content>
        </Dialog.Positioner>
      </Portal>
    </Dialog.Root>
  )
}

function BannerFormBody({ banner, onClose, onSubmit }: Omit<BannerFormDialogProps, 'open'>) {
  const isEdit = Boolean(banner)
  const fileInput = useRef<HTMLInputElement>(null)
  const [file, setFile] = useState<File | null>(null)
  const [fileError, setFileError] = useState<string | null>(null)
  const [formError, setFormError] = useState<string | null>(null)

  const previewUrl = useMemo(() => (file ? URL.createObjectURL(file) : null), [file])
  useEffect(
    () => () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl)
    },
    [previewUrl],
  )

  const {
    clearErrors,
    formState: { errors, isSubmitting },
    handleSubmit,
    register,
    setError,
    setValue,
    watch,
  } = useForm<BannerFormValues>({
    defaultValues: {
      isActive: banner?.isActive ?? true,
      subtitle: banner?.subtitle ?? '',
      title: banner?.title ?? '',
    },
    mode: 'onBlur',
    reValidateMode: 'onChange',
    resolver: zodResolver(bannerFormSchema),
  })

  const isActive = watch('isActive')
  const titleRegistration = register('title')
  const currentImage = previewUrl ?? (banner ? optimizeBannerImage(banner.imageUrl, 800) : null)

  function handleFile(event: ChangeEvent<HTMLInputElement>) {
    const selected = event.target.files?.[0] ?? null
    event.target.value = ''
    if (!selected) return

    const invalid = validateImageFile(selected)
    setFormError(null)
    setFileError(invalid)
    setFile(invalid ? null : selected)
  }

  const submit = async (values: BannerFormValues) => {
    setFormError(null)

    if (!isEdit && !file) {
      setFileError('Chọn ảnh nền cho banner.')
      return
    }

    try {
      await onSubmit(values, file)
    } catch (error) {
      const mapped = mapAdminFormError(normalizeApiError(error), formFields)
      for (const [field, message] of Object.entries(mapped.fieldErrors)) {
        setError(field as keyof BannerFormValues, { message, type: 'server' })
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
        <Dialog.Title color="text.heading">{isEdit ? 'Sửa banner' : 'Thêm banner'}</Dialog.Title>
      </Dialog.Header>
      <Dialog.Body>
        <form id="banner-form" noValidate onSubmit={handleSubmit(submit)}>
          <VStack align="stretch" gap="4">
            {formError ? <FormErrorAlert message={formError} /> : null}

            <Field.Root invalid={Boolean(fileError)} required={!isEdit}>
              <Field.Label color="text.body" fontWeight="semibold">
                Ảnh nền {isEdit ? null : <Field.RequiredIndicator />}
              </Field.Label>
              <Box
                bg="background.secondary"
                borderColor="border.default"
                borderRadius="lg"
                borderWidth="1px"
                overflow="hidden"
                w="full"
              >
                {currentImage ? (
                  <img alt="Xem trước ảnh nền banner" className="aspect-[21/9] w-full object-cover" src={currentImage} />
                ) : (
                  <Text color="text.muted" fontSize="sm" p="8" textAlign="center">
                    Chưa chọn ảnh
                  </Text>
                )}
              </Box>
              <Button
                borderColor="border.default"
                color="text.body"
                onClick={() => fileInput.current?.click()}
                size="sm"
                variant="outline"
              >
                <ImagePlus aria-hidden size={16} />
                {currentImage ? 'Đổi ảnh' : 'Chọn ảnh'}
              </Button>
              <input
                accept={ACCEPTED_IMAGE_TYPES.join(',')}
                aria-label="Chọn ảnh nền banner"
                className="sr-only"
                onChange={handleFile}
                ref={fileInput}
                tabIndex={-1}
                type="file"
              />
              <Field.HelperText color="text.muted">
                JPG, PNG hoặc WebP, tối đa 5MB. Khuyến nghị 1920×800 (tỷ lệ ~21:9); chữ nằm bên trái ảnh.
              </Field.HelperText>
              {fileError ? <Field.ErrorText color="primary.main">{fileError}</Field.ErrorText> : null}
            </Field.Root>

            <Field.Root invalid={Boolean(errors.title)} required>
              <Field.Label color="text.body" fontWeight="semibold">
                Tiêu đề <Field.RequiredIndicator />
              </Field.Label>
              <Input
                {...titleRegistration}
                {...inputStyle}
                onChange={(event) => {
                  setFormError(null)
                  if (errors.title?.type === 'server') clearErrors('title')
                  void titleRegistration.onChange(event)
                }}
              />
              {errors.title ? <Field.ErrorText color="primary.main">{errors.title.message}</Field.ErrorText> : null}
            </Field.Root>

            <Field.Root invalid={Boolean(errors.subtitle)}>
              <Field.Label color="text.body" fontWeight="semibold">
                Phụ đề
              </Field.Label>
              <Textarea {...register('subtitle')} {...inputStyle} rows={3} />
              {errors.subtitle ? (
                <Field.ErrorText color="primary.main">{errors.subtitle.message}</Field.ErrorText>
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
              <Checkbox.Label color="text.body">Hiển thị banner trên trang chủ</Checkbox.Label>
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
        <PrimaryButton form="banner-form" loading={isSubmitting} loadingText="Đang lưu…" type="submit">
          {isEdit ? 'Lưu thay đổi' : 'Tạo banner'}
        </PrimaryButton>
      </Dialog.Footer>
    </>
  )
}
