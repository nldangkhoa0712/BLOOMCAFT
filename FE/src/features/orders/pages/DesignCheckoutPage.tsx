import { Box, Heading, Text } from '@chakra-ui/react'
import { Link, useNavigate, useParams } from 'react-router-dom'

import { useAddressesQuery } from '@/features/addresses/hooks/useAddresses'
import { CheckoutForm } from '@/features/orders/components/CheckoutForm'
import { useCreateDesignOrderMutation, useDesignQuoteQuery } from '@/features/orders/hooks/useOrders'
import type { CreateOrderPayload } from '@/features/orders/types/order'
import { toCheckoutQuote } from '@/features/orders/utils/designQuote'
import { ingredientIssueText } from '@/features/orders/utils/ingredientIssue'
import { normalizeApiError } from '@/shared/api/errors'
import { PrimaryButton } from '@/shared/ui/PrimaryButton'

/** Thanh toán bó hoa thiết kế bằng AI: một bó duy nhất, đi thẳng tới checkout và không đụng tới giỏ hàng. */
export function DesignCheckoutPage() {
  const { designId = '', versionId = '' } = useParams()
  const navigate = useNavigate()
  const quoteQuery = useDesignQuoteQuery(designId, versionId)
  const addressesQuery = useAddressesQuery()
  const createOrder = useCreateDesignOrderMutation()

  if (quoteQuery.isPending || addressesQuery.isPending) {
    return (
      <Box aria-label="Đang tải trang đặt mua" py="16" role="status" textAlign="center">
        <Text color="text.muted">Đang tải thông tin đặt mua...</Text>
      </Box>
    )
  }

  if (quoteQuery.isError) {
    const error = normalizeApiError(quoteQuery.error)
    const notSelected = error.code === 'VERSION_NOT_SELECTED'
    const notFound = error.code === 'DESIGN_NOT_FOUND' || error.code === 'VERSION_NOT_FOUND'

    return (
      <Box py="16" role="alert" textAlign="center">
        <Heading as="h1" color="text.heading" size="2xl">
          {notFound ? 'Không tìm thấy thiết kế' : notSelected ? 'Chưa chốt phương án' : 'Không tải được trang đặt mua'}
        </Heading>
        <Text color="text.muted" mt="2">
          {error.message}
        </Text>
        {notSelected || !notFound ? (
          <PrimaryButton asChild mt="6">
            <Link to={`/designer/${designId}`}>Về trang thiết kế</Link>
          </PrimaryButton>
        ) : (
          <PrimaryButton asChild mt="6">
            <Link to="/designer/history">Về lịch sử thiết kế</Link>
          </PrimaryButton>
        )}
      </Box>
    )
  }

  const quote = quoteQuery.data
  if (!quote) return null

  const handleSubmit = async (payload: CreateOrderPayload) => {
    const order = await createOrder.mutateAsync({ ...payload, designId, versionId })
    // Đơn VNPay: chuyển thẳng sang cổng thanh toán. Chưa tạo được link thì vào chi tiết đơn để bấm "Thanh toán".
    if (order.payment) {
      window.location.assign(order.payment.paymentUrl)
      return
    }
    navigate(`/account/orders/${order.id}`, { replace: true, state: { justPlaced: true } })
  }

  return (
    <Box as="section" py={{ base: '8', md: '12' }}>
      <Link
        className="mb-4 inline-block text-sm text-text-muted no-underline hover:text-primary-main focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-main"
        to={`/designer/${designId}`}
      >
        ← Quay lại thiết kế
      </Link>
      <Heading as="h1" color="text.heading" mb="6" size={{ base: '3xl', md: '4xl' }}>
        Đặt mua bó hoa thiết kế
      </Heading>

      <Box
        bg="surface.card"
        borderColor="border.default"
        borderRadius="2xl"
        borderWidth="1px"
        mb="6"
        p={{ base: '4', md: '6' }}
      >
        <Heading as="h2" color="text.heading" size="lg">
          {quote.name}
        </Heading>
        <Text color="text.muted" fontSize="sm" mt="1">
          Bó hoa được cắm riêng theo thiết kế của bạn, giá cố định theo phương án đã chọn. Nguyên liệu sẽ được giữ chỗ
          ngay khi bạn đặt hàng.
        </Text>
        <Box as="ul" display="grid" gap="1" listStyleType="none" m="0" mt="3" p="0">
          {quote.ingredients.map((ingredient) => (
            <Box as="li" color="text.body" display="flex" fontSize="sm" justifyContent="space-between" key={ingredient.name}>
              <span>{ingredient.name}</span>
              <span>
                {Number(ingredient.quantity).toLocaleString('vi-VN', { maximumFractionDigits: 3 })} {ingredient.unit}
              </span>
            </Box>
          ))}
        </Box>
        {quote.issues.length > 0 ? (
          <Box as="ul" color="text.heading" fontSize="sm" m="0" mt="3" pl="5" role="alert">
            {quote.issues.map((issue) => (
              <li key={issue.ingredientId}>{ingredientIssueText(issue)}</li>
            ))}
          </Box>
        ) : null}
      </Box>

      {/* Địa chỉ lỗi tải thì vẫn đặt được bằng cách nhập địa chỉ mới. */}
      <CheckoutForm
        addresses={addressesQuery.data ?? []}
        blockedNotice={
          quote.issues.length > 0 ? (
            <>
              Một số nguyên liệu không còn đủ để làm bó hoa này.{' '}
              <Link className="text-primary-main underline" to={`/designer/${designId}`}>
                Tạo lại thiết kế
              </Link>
            </>
          ) : (
            <>
              Bạn đã đặt mua phương án này rồi.{' '}
              <Link className="text-primary-main underline" to="/account/orders">
                Xem đơn hàng
              </Link>
            </>
          )
        }
        onSubmit={handleSubmit}
        quote={toCheckoutQuote(quote)}
      />
    </Box>
  )
}
