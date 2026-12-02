import { Box, Heading, Text } from '@chakra-ui/react'
import { Link, useNavigate } from 'react-router-dom'

import { useAddressesQuery } from '@/features/addresses/hooks/useAddresses'
import { CheckoutForm } from '@/features/orders/components/CheckoutForm'
import { useCheckoutQuoteQuery, useCreateOrderMutation } from '@/features/orders/hooks/useOrders'
import type { CreateOrderPayload } from '@/features/orders/types/order'
import { PrimaryButton } from '@/shared/ui/PrimaryButton'

export function CheckoutPage() {
  const navigate = useNavigate()
  const quoteQuery = useCheckoutQuoteQuery()
  const addressesQuery = useAddressesQuery()
  const createOrder = useCreateOrderMutation()

  if (quoteQuery.isPending || addressesQuery.isPending) {
    return (
      <Box aria-label="Đang tải trang thanh toán" py="16" role="status" textAlign="center">
        <Text color="text.muted">Đang tải thông tin thanh toán...</Text>
      </Box>
    )
  }

  if (quoteQuery.isError) {
    return (
      <Box py="16" role="alert" textAlign="center">
        <Heading as="h1" color="text.heading" size="2xl">
          Không tải được trang thanh toán
        </Heading>
        <Text color="text.muted" mt="2">
          {quoteQuery.error.message}
        </Text>
        <PrimaryButton mt="6" onClick={() => quoteQuery.refetch()}>
          Thử lại
        </PrimaryButton>
      </Box>
    )
  }

  const quote = quoteQuery.data

  if (!quote || quote.cart.items.length === 0) {
    return (
      <Box py={{ base: '12', md: '20' }} textAlign="center">
        <Heading as="h1" color="text.heading" size={{ base: '3xl', md: '4xl' }}>
          Giỏ hàng của bạn đang trống
        </Heading>
        <Text color="text.muted" mt="3">
          Hãy chọn một bó hoa trước khi thanh toán.
        </Text>
        <PrimaryButton asChild mt="6" size="lg">
          <Link to="/products">Khám phá sản phẩm</Link>
        </PrimaryButton>
      </Box>
    )
  }

  const handleSubmit = async (payload: CreateOrderPayload) => {
    const order = await createOrder.mutateAsync(payload)
    // Đơn VNPay: chuyển thẳng sang cổng thanh toán. Chưa tạo được link thì vào chi tiết đơn để bấm "Thanh toán".
    if (order.payment) {
      window.location.assign(order.payment.paymentUrl)
      return
    }
    navigate(`/account/orders/${order.id}`, { replace: true, state: { justPlaced: true } })
  }

  return (
    <Box as="section" py={{ base: '8', md: '12' }}>
      <Heading as="h1" color="text.heading" mb="8" size={{ base: '3xl', md: '4xl' }}>
        Thanh toán
      </Heading>
      {/* Địa chỉ lỗi tải thì vẫn đặt được bằng cách nhập địa chỉ mới. */}
      <CheckoutForm addresses={addressesQuery.data ?? []} onSubmit={handleSubmit} quote={quote} />
    </Box>
  )
}
