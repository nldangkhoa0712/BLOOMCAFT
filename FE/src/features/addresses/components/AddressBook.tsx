import { Badge, Box, Button, Heading, HStack, Text, VStack } from '@chakra-ui/react'
import { MapPin, Pencil, Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'

import { ConfirmDialog } from '@/features/admin/components/ConfirmDialog'
import { AddressFormDialog } from '@/features/addresses/components/AddressFormDialog'
import {
  useAddressesQuery,
  useCreateAddressMutation,
  useDeleteAddressMutation,
  useSetDefaultAddressMutation,
  useUpdateAddressMutation,
} from '@/features/addresses/hooks/useAddresses'
import { MAX_ADDRESSES, type Address, type AddressInput } from '@/features/addresses/types/address'
import { formatAddressLine } from '@/features/addresses/utils/formatAddress'
import { FormErrorAlert } from '@/features/identity/components/FormErrorAlert'
import { PrimaryButton } from '@/shared/ui/PrimaryButton'

type DialogState = { mode: 'closed' } | { mode: 'create' } | { address: Address; mode: 'edit' }

/** Sổ địa chỉ trong trang tài khoản: thêm, sửa, xóa và đặt mặc định. */
export function AddressBook() {
  const addressesQuery = useAddressesQuery()
  const createAddress = useCreateAddressMutation()
  const updateAddress = useUpdateAddressMutation()
  const setDefault = useSetDefaultAddressMutation()
  const deleteAddress = useDeleteAddressMutation()
  const [dialog, setDialog] = useState<DialogState>({ mode: 'closed' })
  const [pendingDelete, setPendingDelete] = useState<Address | null>(null)

  const busy = setDefault.isPending || deleteAddress.isPending
  const actionError = setDefault.error ?? deleteAddress.error

  const addresses = addressesQuery.data ?? []
  const limitReached = addresses.length >= MAX_ADDRESSES

  const closeDialog = () => setDialog({ mode: 'closed' })

  const handleSubmit = async (input: AddressInput, makeDefault: boolean) => {
    if (dialog.mode === 'edit') {
      await updateAddress.mutateAsync({ addressId: dialog.address.id, input, makeDefault })
    } else {
      await createAddress.mutateAsync({ input, isDefault: makeDefault })
    }
    closeDialog()
  }

  return (
    <Box as="section" aria-labelledby="address-book-heading">
      <HStack gap="4" justify="space-between" mb="4">
        <VStack align="start" gap="1">
          <Heading as="h2" color="text.heading" id="address-book-heading" size="xl">
            Sổ địa chỉ
          </Heading>
          <Text color="text.muted" fontSize="sm">
            Lưu tối đa {MAX_ADDRESSES} địa chỉ để đặt hàng nhanh hơn.
          </Text>
        </VStack>
        <PrimaryButton
          disabled={limitReached || addressesQuery.isPending || addressesQuery.isError}
          onClick={() => {
            setDefault.reset()
            deleteAddress.reset()
            setDialog({ mode: 'create' })
          }}
          size="sm"
        >
          <Plus aria-hidden size={16} />
          Thêm địa chỉ
        </PrimaryButton>
      </HStack>

      {actionError ? (
        <Box mb="4">
          <FormErrorAlert message={actionError.message} />
        </Box>
      ) : null}

      {addressesQuery.isPending ? (
        <Text color="text.muted" role="status">
          Đang tải sổ địa chỉ...
        </Text>
      ) : addressesQuery.isError ? (
        <Box role="alert">
          <Text color="text.muted">Chưa thể tải sổ địa chỉ.</Text>
          <Button mt="2" onClick={() => addressesQuery.refetch()} size="sm" variant="outline">
            Thử lại
          </Button>
        </Box>
      ) : addresses.length === 0 ? (
        <Box
          bg="surface.card"
          borderColor="border.default"
          borderRadius="2xl"
          borderStyle="dashed"
          borderWidth="1px"
          p="6"
          textAlign="center"
        >
          <MapPin aria-hidden className="mx-auto text-primary-main" size={28} />
          <Text color="text.muted" mt="2">
            Bạn chưa lưu địa chỉ nào.
          </Text>
        </Box>
      ) : (
        <Box as="ul" display="grid" gap="3" listStyleType="none" m="0" p="0">
          {addresses.map((address) => (
            <Box
              as="li"
              bg="surface.card"
              borderColor={address.isDefault ? 'primary.main' : 'border.default'}
              borderRadius="2xl"
              borderWidth="1px"
              key={address.id}
              p="4"
            >
              <HStack flexWrap="wrap" gap="2" justify="space-between">
                <HStack flexWrap="wrap" gap="2">
                  <Text color="text.heading" fontWeight="semibold">
                    {address.recipientName}
                  </Text>
                  <Text color="text.muted" fontSize="sm">
                    {address.recipientPhone}
                  </Text>
                  {address.label ? (
                    <Badge
                      bg="background.secondary"
                      borderColor="border.default"
                      borderRadius="full"
                      borderWidth="1px"
                      color="text.muted"
                      px="2.5"
                    >
                      {address.label}
                    </Badge>
                  ) : null}
                  {address.isDefault ? (
                    <Badge
                      bg="primary.soft"
                      borderColor="primary.main"
                      borderRadius="full"
                      borderWidth="1px"
                      color="primary.onSoft"
                      px="2.5"
                    >
                      Mặc định
                    </Badge>
                  ) : null}
                </HStack>
              </HStack>
              <Text color="text.body" fontSize="sm" mt="2">
                {formatAddressLine(address)}
              </Text>
              <HStack flexWrap="wrap" gap="2" mt="3">
                <Button
                  aria-label={`Sửa địa chỉ của ${address.recipientName}`}
                  color="text.body"
                  disabled={busy}
                  onClick={() => {
                    setDefault.reset()
                    deleteAddress.reset()
                    setDialog({ address, mode: 'edit' })
                  }}
                  size="sm"
                  variant="ghost"
                  _hover={{ bg: 'accent.peach', color: 'accent.onPeach' }}
                >
                  <Pencil aria-hidden size={16} />
                  Sửa
                </Button>
                {address.isDefault ? null : (
                  <Button
                    aria-label={`Đặt địa chỉ của ${address.recipientName} làm mặc định`}
                    color="text.body"
                    disabled={busy}
                    loading={setDefault.isPending && setDefault.variables === address.id}
                    onClick={() => {
                      deleteAddress.reset()
                      setDefault.mutate(address.id)
                    }}
                    size="sm"
                    variant="ghost"
                    _hover={{ bg: 'accent.peach', color: 'accent.onPeach' }}
                  >
                    Đặt mặc định
                  </Button>
                )}
                <Button
                  aria-label={`Xóa địa chỉ của ${address.recipientName}`}
                  color="text.muted"
                  disabled={busy}
                  onClick={() => setPendingDelete(address)}
                  size="sm"
                  variant="ghost"
                  _hover={{ bg: 'accent.peach', color: 'accent.onPeach' }}
                >
                  <Trash2 aria-hidden size={16} />
                  Xóa
                </Button>
              </HStack>
            </Box>
          ))}
        </Box>
      )}

      <AddressFormDialog
        address={dialog.mode === 'edit' ? dialog.address : undefined}
        onClose={closeDialog}
        onSubmit={handleSubmit}
        open={dialog.mode !== 'closed'}
      />

      <ConfirmDialog
        confirmLabel="Xóa địa chỉ"
        description={
          pendingDelete
            ? `Địa chỉ của ${pendingDelete.recipientName} (${formatAddressLine(pendingDelete)}) sẽ bị xóa khỏi sổ địa chỉ.`
            : ''
        }
        loading={deleteAddress.isPending}
        onCancel={() => setPendingDelete(null)}
        onConfirm={() => {
          if (!pendingDelete) return
          setDefault.reset()
          deleteAddress.mutate(pendingDelete.id, { onSettled: () => setPendingDelete(null) })
        }}
        open={pendingDelete !== null}
        title="Xóa địa chỉ?"
      />
    </Box>
  )
}
