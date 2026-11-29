import type { AxiosInstance } from 'axios'
import { z } from 'zod'

import type { Address, AddressInput } from '@/features/addresses/types/address'
import { apiClient } from '@/shared/api/client'
import { apiSuccessSchema } from '@/shared/api/contracts'
import { normalizeApiError } from '@/shared/api/errors'

export const addressSchema = z.object({
  addressLine: z.string(),
  id: z.string().uuid(),
  isDefault: z.boolean(),
  label: z.string().nullable(),
  province: z.string(),
  recipientName: z.string(),
  recipientPhone: z.string(),
  ward: z.string().nullable(),
})

const addressResponseSchema = apiSuccessSchema(addressSchema)
const addressListResponseSchema = apiSuccessSchema(z.array(addressSchema))
const emptyResponseSchema = apiSuccessSchema(z.null())

const addressesPath = '/api/v1/addresses'

export function createAddressService(client: AxiosInstance) {
  async function run<T>(request: () => Promise<{ data: unknown }>, parse: (data: unknown) => T): Promise<T> {
    try {
      return parse((await request()).data)
    } catch (error) {
      throw normalizeApiError(error)
    }
  }

  const parseAddress = (data: unknown): Address => addressResponseSchema.parse(data).data

  return {
    create: (input: AddressInput, isDefault: boolean) =>
      run(() => client.post(addressesPath, { ...input, isDefault }), parseAddress),

    list: () => run(() => client.get(addressesPath), (data) => addressListResponseSchema.parse(data).data),

    remove: (addressId: string) =>
      run(
        () => client.delete(`${addressesPath}/${encodeURIComponent(addressId)}`),
        (data) => {
          emptyResponseSchema.parse(data)
        },
      ),

    setDefault: (addressId: string) =>
      run(() => client.put(`${addressesPath}/${encodeURIComponent(addressId)}/default`), parseAddress),

    /** `makeDefault` chỉ gửi `isDefault: true`; BE không nhận `false` (đổi mặc định bằng cách chọn địa chỉ khác). */
    update: (addressId: string, input: AddressInput, makeDefault: boolean) =>
      run(
        () =>
          client.patch(`${addressesPath}/${encodeURIComponent(addressId)}`, {
            ...input,
            ...(makeDefault ? { isDefault: true } : {}),
          }),
        parseAddress,
      ),
  }
}

export const addressService = createAddressService(apiClient)
