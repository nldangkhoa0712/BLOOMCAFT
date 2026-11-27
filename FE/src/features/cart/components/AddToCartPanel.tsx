import { Box, HStack, Text } from '@chakra-ui/react'
import { ShoppingBag } from 'lucide-react'
import { useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'

import { useAppSelector } from '@/app/store/hooks'
import { QuantityStepper } from '@/features/cart/components/QuantityStepper'
import { useAddToCartMutation } from '@/features/cart/hooks/useCart'
import { FormErrorAlert } from '@/features/identity/components/FormErrorAlert'
import { PrimaryButton } from '@/shared/ui/PrimaryButton'

const MAX_LINE_QUANTITY = 20

interface AddToCartPanelProps {
  availableQuantity: number
  productId: string
  productName: string
}

/** Khu vực chọn số lượng và thêm vào giỏ ở trang chi tiết sản phẩm. Khách chưa đăng nhập được đưa tới /login rồi quay lại. */
export function AddToCartPanel({ availableQuantity, productId, productName }: AddToCartPanelProps) {
  const navigate = useNavigate()
  const location = useLocation()
  const authStatus = useAppSelector((state) => state.auth.status)
  const addToCart = useAddToCartMutation()
  const [requested, setRequested] = useState(1)

  const maxQuantity = Math.min(MAX_LINE_QUANTITY, availableQuantity)
  const quantity = Math.min(requested, Math.max(maxQuantity, 1))

  if (availableQuantity <= 0) {
    return (
      <Box mt="8">
        <PrimaryButton disabled size="lg" w={{ base: 'full', sm: 'auto' }}>
          Hết hàng
        </PrimaryButton>
        <Text color="text.muted" fontSize="sm" mt="2">
          Sản phẩm này tạm thời hết hàng. Vui lòng quay lại sau.
        </Text>
      </Box>
    )
  }

  function handleAdd() {
    if (authStatus !== 'authenticated') {
      navigate('/login', { state: { returnTo: `${location.pathname}${location.search}` } })
      return
    }

    addToCart.mutate({ productId, quantity })
  }

  const needsLogin = authStatus === 'unauthenticated'

  return (
    <Box mt="8">
      <HStack flexWrap="wrap" gap="4">
        <QuantityStepper
          disabled={addToCart.isPending}
          label={productName}
          max={maxQuantity}
          onChange={(value) => {
            addToCart.reset()
            setRequested(value)
          }}
          value={quantity}
        />
        <PrimaryButton
          disabled={authStatus === 'initializing'}
          loading={addToCart.isPending}
          loadingText="Đang thêm…"
          onClick={handleAdd}
          size="lg"
          w={{ base: 'full', sm: 'auto' }}
        >
          <ShoppingBag aria-hidden size={18} />
          {needsLogin ? 'Đăng nhập để thêm vào giỏ' : 'Thêm vào giỏ'}
        </PrimaryButton>
      </HStack>

      {availableQuantity <= 5 ? (
        <Text color="text.muted" fontSize="sm" mt="3">
          Chỉ còn {availableQuantity} sản phẩm.
        </Text>
      ) : null}

      {addToCart.isSuccess ? (
        <Text color="text.heading" mt="3" role="status">
          Đã thêm vào giỏ hàng.{' '}
          <Link className="font-semibold text-primary-main underline underline-offset-4" to="/cart">
            Xem giỏ hàng
          </Link>
        </Text>
      ) : null}

      {addToCart.isError ? (
        <Box mt="3">
          <FormErrorAlert message={addToCart.error.message} />
        </Box>
      ) : null}
    </Box>
  )
}
