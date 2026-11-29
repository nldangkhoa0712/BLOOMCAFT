import { Field, Input, VStack } from '@chakra-ui/react'

import type { AddressFormValues } from '@/features/addresses/schemas/addressSchemas'
import { useFormContext } from '@/shared/forms/schema'

/** Mọi form dùng nhóm trường này phải có giá trị dạng `{ address: AddressFormValues, ... }`. */
export interface AddressScopedValues {
  address: AddressFormValues
}

interface AddressFieldsGroupProps {
  /** Tiền tố id để nhiều nhóm trường trên cùng trang không trùng id. */
  idPrefix: string
  /** Hiện ô "Nhãn địa chỉ" (Nhà, Công ty...). */
  showLabel?: boolean
}

const inputStyle = {
  bg: 'surface.card',
  borderColor: 'border.default',
  _focusVisible: { borderColor: 'primary.main', outlineColor: 'primary.main' },
  _invalid: { borderColor: 'primary.main' },
} as const

export function AddressFieldsGroup({ idPrefix, showLabel = false }: AddressFieldsGroupProps) {
  const {
    clearErrors,
    formState: { errors },
    register,
  } = useFormContext<AddressScopedValues>()
  const fieldErrors = errors.address

  /** Gõ lại thì xóa lỗi do server báo cho riêng ô đó. */
  const clearServerError = (field: keyof AddressFormValues) => {
    if (fieldErrors?.[field]?.type === 'server') clearErrors(`address.${field}`)
  }

  const bind = (field: keyof AddressFormValues) => {
    const registration = register(`address.${field}`)
    return {
      ...registration,
      onChange: (event: Parameters<typeof registration.onChange>[0]) => {
        clearServerError(field)
        return registration.onChange(event)
      },
    }
  }

  return (
    <VStack align="stretch" gap="4">
      <Field.Root invalid={Boolean(fieldErrors?.recipientName)} required>
        <Field.Label color="text.body" fontWeight="semibold">
          Họ và tên người nhận <Field.RequiredIndicator />
        </Field.Label>
        <Input
          {...bind('recipientName')}
          {...inputStyle}
          aria-describedby={fieldErrors?.recipientName ? `${idPrefix}-name-error` : undefined}
          autoComplete="name"
          id={`${idPrefix}-name`}
        />
        {fieldErrors?.recipientName ? (
          <Field.ErrorText color="primary.main" id={`${idPrefix}-name-error`}>
            {fieldErrors.recipientName.message}
          </Field.ErrorText>
        ) : null}
      </Field.Root>

      <Field.Root invalid={Boolean(fieldErrors?.recipientPhone)} required>
        <Field.Label color="text.body" fontWeight="semibold">
          Số điện thoại <Field.RequiredIndicator />
        </Field.Label>
        <Input
          {...bind('recipientPhone')}
          {...inputStyle}
          aria-describedby={fieldErrors?.recipientPhone ? `${idPrefix}-phone-error` : undefined}
          autoComplete="tel"
          id={`${idPrefix}-phone`}
          inputMode="tel"
          placeholder="090 123 4567"
          type="tel"
        />
        {fieldErrors?.recipientPhone ? (
          <Field.ErrorText color="primary.main" id={`${idPrefix}-phone-error`}>
            {fieldErrors.recipientPhone.message}
          </Field.ErrorText>
        ) : null}
      </Field.Root>

      <Field.Root invalid={Boolean(fieldErrors?.province)} required>
        <Field.Label color="text.body" fontWeight="semibold">
          Tỉnh / Thành phố <Field.RequiredIndicator />
        </Field.Label>
        <Input
          {...bind('province')}
          {...inputStyle}
          aria-describedby={fieldErrors?.province ? `${idPrefix}-province-error` : undefined}
          autoComplete="address-level1"
          id={`${idPrefix}-province`}
        />
        {fieldErrors?.province ? (
          <Field.ErrorText color="primary.main" id={`${idPrefix}-province-error`}>
            {fieldErrors.province.message}
          </Field.ErrorText>
        ) : null}
      </Field.Root>

      <Field.Root invalid={Boolean(fieldErrors?.ward)}>
        <Field.Label color="text.body" fontWeight="semibold">
          Phường / Xã <Field.RequiredIndicator fallback="(không bắt buộc)" />
        </Field.Label>
        <Input
          {...bind('ward')}
          {...inputStyle}
          aria-describedby={fieldErrors?.ward ? `${idPrefix}-ward-error` : undefined}
          autoComplete="address-level2"
          id={`${idPrefix}-ward`}
        />
        {fieldErrors?.ward ? (
          <Field.ErrorText color="primary.main" id={`${idPrefix}-ward-error`}>
            {fieldErrors.ward.message}
          </Field.ErrorText>
        ) : null}
      </Field.Root>

      <Field.Root invalid={Boolean(fieldErrors?.addressLine)} required>
        <Field.Label color="text.body" fontWeight="semibold">
          Địa chỉ cụ thể <Field.RequiredIndicator />
        </Field.Label>
        <Input
          {...bind('addressLine')}
          {...inputStyle}
          aria-describedby={fieldErrors?.addressLine ? `${idPrefix}-line-error` : undefined}
          autoComplete="street-address"
          id={`${idPrefix}-line`}
          placeholder="Số nhà, tên đường"
        />
        {fieldErrors?.addressLine ? (
          <Field.ErrorText color="primary.main" id={`${idPrefix}-line-error`}>
            {fieldErrors.addressLine.message}
          </Field.ErrorText>
        ) : null}
      </Field.Root>

      {showLabel ? (
        <Field.Root invalid={Boolean(fieldErrors?.label)}>
          <Field.Label color="text.body" fontWeight="semibold">
            Nhãn địa chỉ <Field.RequiredIndicator fallback="(không bắt buộc)" />
          </Field.Label>
          <Input
            {...bind('label')}
            {...inputStyle}
            aria-describedby={fieldErrors?.label ? `${idPrefix}-label-error` : undefined}
            id={`${idPrefix}-label`}
            placeholder="Ví dụ: Nhà, Công ty"
          />
          {fieldErrors?.label ? (
            <Field.ErrorText color="primary.main" id={`${idPrefix}-label-error`}>
              {fieldErrors.label.message}
            </Field.ErrorText>
          ) : null}
        </Field.Root>
      ) : null}
    </VStack>
  )
}
