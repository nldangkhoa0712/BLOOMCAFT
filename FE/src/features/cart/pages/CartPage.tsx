import { Box, Button, Heading, HStack, Text } from '@chakra-ui/react'
import { Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'

import { ConfirmDialog } from '@/features/admin/components/ConfirmDialog'
import { QuantityStepper } from '@/features/cart/components/QuantityStepper'
import {
  useCartQuery,
  useClearCartMutation,
  useRemoveCartItemMutation,
  useSetCartQuantityMutation,
} from '@/features/cart/hooks/useCart'
import type { CartItem } from '@/features/cart/types/cart'
import { ProductImagePlaceholder } from '@/features/catalog/components/ProductCard'
import { FormErrorAlert } from '@/features/identity/components/FormErrorAlert'
import { formatVnd } from '@/shared/lib/formatPrice'
import { PrimaryButton } from '@/shared/ui/PrimaryButton'

function lineWarning(item: CartItem): string | null {
  switch (item.status) {
    case 'UNAVAILABLE':
      return 'Sản phẩm này hiện không còn được bán. Vui lòng xóa khỏi giỏ hàng.'
    case 'OUT_OF_STOCK':
      return 'Sản phẩm đã hết hàng. Vui lòng xóa khỏi giỏ hàng.'
    case 'INSUFFICIENT_STOCK':
      return `Chỉ còn ${item.maxQuantity} sản phẩm. Vui lòng giảm số lượng.`
    default:
      return null
  }
}

interface CartLineProps {
  busy: boolean
  item: CartItem
  onChangeQuantity: (productId: string, quantity: number) => void
  onRemove: (productId: string) => void
}

function CartLine({ busy, item, onChangeQuantity, onRemove }: CartLineProps) {
  const warning = lineWarning(item)
  const canEditQuantity = item.status === 'OK' || item.status === 'INSUFFICIENT_STOCK'

  return (
    <Box
      as="li"
      bg="surface.card"
      borderColor={warning ? 'primary.main' : 'border.default'}
      borderRadius="2xl"
      borderWidth="1px"
      p="4"
    >
      <Box display="grid" gap="4" gridTemplateColumns={{ base: '5rem 1fr', sm: '7rem 1fr' }}>
        <Link to={`/products/${encodeURIComponent(item.slug)}`}>
          <Box aspectRatio="4 / 5" borderRadius="xl" overflow="hidden">
            {item.image ? (
              <img
                alt={item.image.altText ?? item.name}
                className="h-full w-full object-cover"
                loading="lazy"
                src={item.image.secureUrl}
              />
            ) : (
              <ProductImagePlaceholder />
            )}
          </Box>
        </Link>

        <Box minW="0">
          <Link
            className="font-heading text-lg font-semibold text-text-heading no-underline hover:text-primary-main focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-main"
            to={`/products/${encodeURIComponent(item.slug)}`}
          >
            {item.name}
          </Link>
          <Text color="text.muted" fontSize="sm" mt="1">
            {formatVnd(item.price)}
          </Text>

          {warning ? (
            <Text color="text.heading" fontSize="sm" fontWeight="medium" mt="2" role="alert">
              {warning}
            </Text>
          ) : null}

          <HStack flexWrap="wrap" gap="3" justify="space-between" mt="3">
            {canEditQuantity ? (
              <QuantityStepper
                disabled={busy}
                label={item.name}
                max={item.maxQuantity}
                onChange={(quantity) => onChangeQuantity(item.productId, quantity)}
                value={item.quantity}
              />
            ) : (
              <Text color="text.muted" fontSize="sm">
                Số lượng: {item.quantity}
              </Text>
            )}
            <Text color="primary.main" fontWeight="semibold">
              {formatVnd(item.lineTotal)}
            </Text>
          </HStack>

          <HStack gap="2" mt="3">
            {item.status === 'INSUFFICIENT_STOCK' ? (
              <Button
                borderColor="border.default"
                color="text.body"
                disabled={busy}
                onClick={() => onChangeQuantity(item.productId, item.maxQuantity)}
                size="sm"
                variant="outline"
              >
                Điều chỉnh về {item.maxQuantity}
              </Button>
            ) : null}
            <Button
              aria-label={`Xóa ${item.name} khỏi giỏ hàng`}
              color="text.muted"
              disabled={busy}
              onClick={() => onRemove(item.productId)}
              size="sm"
              variant="ghost"
              _hover={{ bg: 'accent.peach', color: 'accent.onPeach' }}
            >
              <Trash2 aria-hidden size={16} />
              Xóa
            </Button>
          </HStack>
        </Box>
      </Box>
    </Box>
  )
}

export function CartPage() {
  const cartQuery = useCartQuery()
  const setQuantity = useSetCartQuantityMutation()
  const removeItem = useRemoveCartItemMutation()
  const clearCart = useClearCartMutation()
  const [confirmClear, setConfirmClear] = useState(false)

  const busy = setQuantity.isPending || removeItem.isPending || clearCart.isPending
  const mutationError = setQuantity.error ?? removeItem.error ?? clearCart.error

  if (cartQuery.isPending) {
    return (
      <Box aria-label="Đang tải giỏ hàng" py="16" role="status" textAlign="center">
        <Text color="text.muted">Đang tải giỏ hàng...</Text>
      </Box>
    )
  }

  if (cartQuery.isError) {
    return (
      <Box py="16" role="alert" textAlign="center">
        <Heading as="h1" color="text.heading" size="2xl">
          Không tải được giỏ hàng
        </Heading>
        <Text color="text.muted" mt="2">
          {cartQuery.error.message}
        </Text>
        <PrimaryButton mt="6" onClick={() => cartQuery.refetch()}>
          Thử lại
        </PrimaryButton>
      </Box>
    )
  }

  const cart = cartQuery.data

  if (!cart || cart.items.length === 0) {
    return (
      <Box py={{ base: '12', md: '20' }} textAlign="center">
        <Heading as="h1" color="text.heading" size={{ base: '3xl', md: '4xl' }}>
          Giỏ hàng của bạn đang trống
        </Heading>
        <Text color="text.muted" mt="3">
          Hãy chọn một bó hoa bạn yêu thích để bắt đầu.
        </Text>
        <PrimaryButton asChild mt="6" size="lg">
          <Link to="/products">Khám phá sản phẩm</Link>
        </PrimaryButton>
      </Box>
    )
  }

  return (
    <Box as="section" py={{ base: '8', md: '12' }}>
      <HStack justify="space-between" mb="8">
        <Heading as="h1" color="text.heading" size={{ base: '3xl', md: '4xl' }}>
          Giỏ hàng
        </Heading>
        <Button
          color="text.muted"
          disabled={busy}
          onClick={() => setConfirmClear(true)}
          size="sm"
          variant="ghost"
          _hover={{ bg: 'accent.peach', color: 'accent.onPeach' }}
        >
          Xóa tất cả
        </Button>
      </HStack>

      {mutationError ? (
        <Box mb="4">
          <FormErrorAlert message={mutationError.message} />
        </Box>
      ) : null}

      <Box
        display="grid"
        gap={{ base: '6', lg: '10' }}
        gridTemplateColumns={{ base: '1fr', lg: 'minmax(0, 1fr) 22rem' }}
        alignItems="start"
      >
        <Box as="ul" display="grid" gap="4" listStyleType="none" m="0" p="0">
          {cart.items.map((item) => (
            <CartLine
              busy={busy}
              item={item}
              key={item.productId}
              onChangeQuantity={(productId, quantity) => {
                removeItem.reset()
                clearCart.reset()
                setQuantity.mutate({ productId, quantity })
              }}
              onRemove={(productId) => {
                setQuantity.reset()
                clearCart.reset()
                removeItem.mutate(productId)
              }}
            />
          ))}
        </Box>

        <Box
          as="aside"
          bg="surface.card"
          borderColor="border.default"
          borderRadius="2xl"
          borderWidth="1px"
          p="5"
          position={{ lg: 'sticky' }}
          top="6"
        >
          <Heading as="h2" color="text.heading" size="lg">
            Tóm tắt đơn hàng
          </Heading>
          <HStack justify="space-between" mt="4">
            <Text color="text.body">Tạm tính ({cart.itemCount} sản phẩm)</Text>
            <Text color="text.heading" fontWeight="semibold">
              {formatVnd(cart.subtotal)}
            </Text>
          </HStack>
          <Text color="text.muted" fontSize="sm" mt="2">
            Phí vận chuyển được tính ở bước thanh toán.
          </Text>

          {cart.hasIssues ? (
            <Text color="text.heading" fontSize="sm" fontWeight="medium" mt="4" role="alert">
              Một số sản phẩm cần được điều chỉnh hoặc xóa trước khi thanh toán.
            </Text>
          ) : null}

          {cart.hasIssues ? (
            <PrimaryButton disabled mt="5" w="full" size="lg">
              Thanh toán
            </PrimaryButton>
          ) : (
            <PrimaryButton asChild mt="5" w="full" size="lg">
              <Link to="/checkout">Thanh toán</Link>
            </PrimaryButton>
          )}
          <Text color="text.muted" fontSize="xs" mt="2" textAlign="center">
            Bạn thanh toán khi nhận hàng (COD).
          </Text>
        </Box>
      </Box>

      <ConfirmDialog
        confirmLabel="Xóa tất cả"
        description="Toàn bộ sản phẩm trong giỏ hàng sẽ bị xóa. Bạn có chắc chắn không?"
        loading={clearCart.isPending}
        onCancel={() => setConfirmClear(false)}
        onConfirm={() => {
          setQuantity.reset()
          removeItem.reset()
          clearCart.mutate(undefined, { onSettled: () => setConfirmClear(false) })
        }}
        open={confirmClear}
        title="Xóa toàn bộ giỏ hàng?"
      />
    </Box>
  )
}
