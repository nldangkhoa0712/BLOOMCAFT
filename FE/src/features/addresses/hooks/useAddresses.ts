import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { useAppSelector } from '@/app/store/hooks'
import { addressService } from '@/features/addresses/api/addressService'
import { addressKeys } from '@/features/addresses/hooks/addressKeys'
import type { AddressInput } from '@/features/addresses/types/address'

/** Sổ địa chỉ chỉ tồn tại khi đã đăng nhập; không gọi API và không trả cache cũ khi chưa đăng nhập. */
export function useAddressesQuery() {
  const authenticated = useAppSelector((state) => state.auth.status === 'authenticated')
  const query = useQuery({
    enabled: authenticated,
    queryFn: () => addressService.list(),
    queryKey: addressKeys.all,
    staleTime: 30_000,
  })

  return {
    ...query,
    data: authenticated ? query.data : undefined,
  }
}

/** Mọi thay đổi có thể đổi địa chỉ mặc định của các dòng khác, nên luôn tải lại cả danh sách. */
function useAddressMutation<TVariables>(mutationFn: (variables: TVariables) => Promise<unknown>) {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn,
    onSettled: () => queryClient.invalidateQueries({ queryKey: addressKeys.all }),
  })
}

export function useCreateAddressMutation() {
  return useAddressMutation(({ input, isDefault }: { input: AddressInput; isDefault: boolean }) =>
    addressService.create(input, isDefault),
  )
}

export function useUpdateAddressMutation() {
  return useAddressMutation(
    ({ addressId, input, makeDefault }: { addressId: string; input: AddressInput; makeDefault: boolean }) =>
      addressService.update(addressId, input, makeDefault),
  )
}

export function useSetDefaultAddressMutation() {
  return useAddressMutation((addressId: string) => addressService.setDefault(addressId))
}

export function useDeleteAddressMutation() {
  return useAddressMutation((addressId: string) => addressService.remove(addressId))
}
