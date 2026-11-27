import { Box } from '@chakra-ui/react'
import { ShoppingBag } from 'lucide-react'
import { Link } from 'react-router-dom'

import { useCartQuery } from '@/features/cart/hooks/useCart'

/** Nút giỏ hàng ở header. Khách chưa đăng nhập bấm vào sẽ được chuyển tới /login rồi quay lại giỏ. */
export function CartButton() {
  const count = useCartQuery().data?.itemCount ?? 0
  const label = count > 0 ? `Giỏ hàng, ${count} sản phẩm` : 'Giỏ hàng'

  return (
    <Link
      aria-label={label}
      className="relative inline-flex min-h-11 min-w-11 items-center justify-center rounded-full text-text-heading no-underline transition-colors hover:bg-accent-peach hover:text-accent-onPeach motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-main"
      to="/cart"
    >
      <ShoppingBag aria-hidden size={22} />
      {count > 0 ? (
        <Box
          aria-hidden="true"
          alignItems="center"
          bg="primary.soft"
          borderColor="primary.main"
          borderRadius="full"
          borderWidth="1px"
          color="primary.onSoft"
          display="flex"
          fontSize="xs"
          fontWeight="semibold"
          h="5"
          justifyContent="center"
          minW="5"
          position="absolute"
          px="1"
          right="0"
          top="0"
        >
          {count > 99 ? '99+' : count}
        </Box>
      ) : null}
    </Link>
  )
}
