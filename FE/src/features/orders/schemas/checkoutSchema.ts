import {
  type AddressFormValues,
  addressFormSchema,
  emptyAddressFormValues,
  toAddressInput,
} from '@/features/addresses/schemas/addressSchemas'
import type { CreateOrderPayload } from '@/features/orders/types/order'
import { formatDateOnly } from '@/shared/lib/formatDate'
import { z } from '@/shared/forms/schema'

/** Giá trị `addressId` rỗng nghĩa là người dùng nhập địa chỉ mới. */
export const NEW_ADDRESS_VALUE = ''

/** Dùng chung cho cả khi chọn địa chỉ đã lưu (các ô trống) lẫn khi nhập mới (được kiểm tra bằng `addressFormSchema`). */
const looseAddressSchema = z.object({
  addressLine: z.string(),
  label: z.string(),
  province: z.string(),
  recipientName: z.string(),
  recipientPhone: z.string(),
  ward: z.string(),
})

export function createCheckoutSchema(range: { max: string; min: string }) {
  return z
    .object({
      address: looseAddressSchema,
      addressId: z.string(),
      deliveryDate: z
        .string()
        .min(1, 'Vui lòng chọn ngày giao')
        .refine(
          (value) => value >= range.min && value <= range.max,
          `Ngày giao phải từ ${formatDateOnly(range.min)} đến ${formatDateOnly(range.max)}`,
        ),
      deliveryNote: z.string().trim().max(500, 'Ghi chú không được vượt quá 500 ký tự'),
      paymentMethod: z.enum(['COD', 'VNPAY']),
      saveAddress: z.boolean(),
    })
    .superRefine((values, context) => {
      if (values.addressId !== NEW_ADDRESS_VALUE) return

      const result = addressFormSchema.safeParse(values.address)
      if (result.success) return

      for (const issue of result.error.issues) {
        context.addIssue({ code: 'custom', message: issue.message, path: ['address', ...issue.path] })
      }
    })
}

export type CheckoutFormValues = z.infer<ReturnType<typeof createCheckoutSchema>>

export function defaultCheckoutValues(options: {
  defaultAddressId: string
  deliveryDate: string
}): CheckoutFormValues {
  const address: AddressFormValues = { ...emptyAddressFormValues }

  return {
    address,
    addressId: options.defaultAddressId,
    deliveryDate: options.deliveryDate,
    deliveryNote: '',
    paymentMethod: 'COD',
    saveAddress: false,
  }
}

export function toCreateOrderPayload(values: CheckoutFormValues): CreateOrderPayload {
  const note = values.deliveryNote.trim()
  const common = {
    deliveryDate: values.deliveryDate,
    paymentMethod: values.paymentMethod,
    ...(note === '' ? {} : { deliveryNote: note }),
  }

  if (values.addressId !== NEW_ADDRESS_VALUE) {
    return { ...common, addressId: values.addressId, saveAddress: false }
  }

  return { ...common, address: toAddressInput(values.address), saveAddress: values.saveAddress }
}
