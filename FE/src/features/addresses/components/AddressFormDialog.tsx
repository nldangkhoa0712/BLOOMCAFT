import { Button, Checkbox, Dialog, Portal, Text, VStack } from '@chakra-ui/react'
import { useState } from 'react'

import { AddressFieldsGroup } from '@/features/addresses/components/AddressFieldsGroup'
import {
  type AddressBookFormValues,
  addressBookFormSchema,
  addressFieldNames,
  addressToFormValues,
  emptyAddressFormValues,
  toAddressInput,
} from '@/features/addresses/schemas/addressSchemas'
import type { Address, AddressInput } from '@/features/addresses/types/address'
import { FormErrorAlert } from '@/features/identity/components/FormErrorAlert'
import { normalizeApiError } from '@/shared/api/errors'
import { FormProvider, useForm, zodResolver } from '@/shared/forms/schema'
import { PrimaryButton } from '@/shared/ui/PrimaryButton'

interface AddressFormDialogProps {
  /** Địa chỉ đang sửa; bỏ trống khi thêm mới. */
  address?: Address | undefined
  onClose: () => void
  /** `makeDefault` là `true` khi người dùng muốn địa chỉ này thành mặc định (và trước đó chưa phải). */
  onSubmit: (input: AddressInput, makeDefault: boolean) => Promise<void>
  open: boolean
}

export function AddressFormDialog({ address, onClose, onSubmit, open }: AddressFormDialogProps) {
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
            <AddressFormBody address={address} onClose={onClose} onSubmit={onSubmit} />
          </Dialog.Content>
        </Dialog.Positioner>
      </Portal>
    </Dialog.Root>
  )
}

function AddressFormBody({ address, onClose, onSubmit }: Omit<AddressFormDialogProps, 'open'>) {
  const isEdit = Boolean(address)
  const alreadyDefault = address?.isDefault ?? false
  const [formError, setFormError] = useState<string | null>(null)

  const form = useForm<AddressBookFormValues>({
    defaultValues: {
      address: address ? addressToFormValues(address) : emptyAddressFormValues,
      isDefault: alreadyDefault,
    },
    mode: 'onBlur',
    reValidateMode: 'onChange',
    resolver: zodResolver(addressBookFormSchema),
  })
  const {
    formState: { isSubmitting },
    handleSubmit,
    setError,
    setValue,
    watch,
  } = form
  const isDefault = watch('isDefault')

  const submit = async (values: AddressBookFormValues) => {
    setFormError(null)

    try {
      await onSubmit(toAddressInput(values.address), values.isDefault && !alreadyDefault)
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
      if (!mapped) setFormError(apiError.message)
    }
  }

  return (
    <>
      <Dialog.Header>
        <Dialog.Title color="text.heading">{isEdit ? 'Sửa địa chỉ' : 'Thêm địa chỉ mới'}</Dialog.Title>
      </Dialog.Header>
      <Dialog.Body>
        <FormProvider {...form}>
          <form id="address-form" noValidate onSubmit={handleSubmit(submit)}>
            <VStack align="stretch" gap="4">
              {formError ? <FormErrorAlert message={formError} /> : null}
              <AddressFieldsGroup idPrefix="address-book" showLabel />

              {alreadyDefault ? (
                <Text color="text.muted" fontSize="sm">
                  Đây là địa chỉ mặc định. Để đổi, hãy đặt địa chỉ khác làm mặc định.
                </Text>
              ) : (
                <Checkbox.Root
                  checked={isDefault}
                  onCheckedChange={(event) => setValue('isDefault', event.checked === true, { shouldDirty: true })}
                >
                  <Checkbox.HiddenInput />
                  <Checkbox.Control
                    borderColor="border.default"
                    color="primary.onSoft"
                    _checked={{ bg: 'primary.soft', borderColor: 'primary.main' }}
                  >
                    <Checkbox.Indicator />
                  </Checkbox.Control>
                  <Checkbox.Label color="text.body">Đặt làm địa chỉ mặc định</Checkbox.Label>
                </Checkbox.Root>
              )}
            </VStack>
          </form>
        </FormProvider>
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
        <PrimaryButton form="address-form" loading={isSubmitting} loadingText="Đang lưu…" type="submit">
          {isEdit ? 'Lưu thay đổi' : 'Thêm địa chỉ'}
        </PrimaryButton>
      </Dialog.Footer>
    </>
  )
}
