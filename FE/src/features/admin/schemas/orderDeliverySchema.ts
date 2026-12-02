import {
  type AddressFormValues,
  addressFormSchema,
  normalizePhone,
} from '@/features/addresses/schemas/addressSchemas'
import type { AdminOrderDetail, UpdateOrderDeliveryPayload } from '@/features/admin/types/adminOrder'
import { formatDateOnly } from '@/shared/lib/formatDate'
import { z } from '@/shared/forms/schema'

export const MIN_DELIVERY_REASON_LENGTH = 3
export const MAX_DELIVERY_REASON_LENGTH = 500

/** Phần của đơn mà form sửa thông tin giao cần biết. */
export type EditableDeliveryOrder = Pick<AdminOrderDetail, 'deliveryDate' | 'deliveryDateRange' | 'shippingAddress'>

/** Ngày giao được phép: giữ nguyên ngày cũ (có thể đã qua) hoặc nằm trong khoảng server cho phép. */
export function createOrderDeliverySchema(order: EditableDeliveryOrder) {
  const { max, min } = order.deliveryDateRange

  return z.object({
    address: addressFormSchema,
    deliveryDate: z
      .string()
      .min(1, 'Vui lòng chọn ngày giao')
      .refine(
        (value) => value === order.deliveryDate || (value >= min && value <= max),
        `Ngày giao phải từ ${formatDateOnly(min)} đến ${formatDateOnly(max)}`,
      ),
    reason: z
      .string()
      .trim()
      .min(MIN_DELIVERY_REASON_LENGTH, `Vui lòng nhập lý do (ít nhất ${MIN_DELIVERY_REASON_LENGTH} ký tự)`)
      .max(MAX_DELIVERY_REASON_LENGTH, `Lý do không được vượt quá ${MAX_DELIVERY_REASON_LENGTH} ký tự`),
  })
}

export type OrderDeliveryFormValues = z.infer<ReturnType<typeof createOrderDeliverySchema>>

export function deliveryFormDefaults(order: EditableDeliveryOrder): OrderDeliveryFormValues {
  const { shippingAddress } = order

  return {
    address: {
      addressLine: shippingAddress.addressLine,
      label: '',
      province: shippingAddress.province,
      recipientName: shippingAddress.recipientName,
      recipientPhone: shippingAddress.recipientPhone,
      ward: shippingAddress.ward ?? '',
    },
    deliveryDate: order.deliveryDate,
    reason: '',
  }
}

function sameAddress(values: AddressFormValues, order: EditableDeliveryOrder): boolean {
  const current = order.shippingAddress

  return (
    values.addressLine.trim() === current.addressLine &&
    values.province.trim() === current.province &&
    values.recipientName.trim() === current.recipientName &&
    normalizePhone(values.recipientPhone) === normalizePhone(current.recipientPhone) &&
    (values.ward.trim() || null) === current.ward
  )
}

/** Chỉ gồm phần thật sự đổi; `null` khi không đổi gì (để UI báo thay vì gọi server). */
export function buildDeliveryPayload(
  values: OrderDeliveryFormValues,
  order: EditableDeliveryOrder,
): UpdateOrderDeliveryPayload | null {
  const addressChanged = !sameAddress(values.address, order)
  const dateChanged = values.deliveryDate !== order.deliveryDate

  if (!addressChanged && !dateChanged) return null

  return {
    ...(addressChanged
      ? {
          address: {
            addressLine: values.address.addressLine.trim(),
            province: values.address.province.trim(),
            recipientName: values.address.recipientName.trim(),
            recipientPhone: values.address.recipientPhone.trim(),
            ward: values.address.ward.trim() === '' ? null : values.address.ward.trim(),
          },
        }
      : {}),
    ...(dateChanged ? { deliveryDate: values.deliveryDate } : {}),
    reason: values.reason.trim(),
  }
}
