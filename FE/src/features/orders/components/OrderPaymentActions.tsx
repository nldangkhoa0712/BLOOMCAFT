import { Box, Text } from '@chakra-ui/react'
import { useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useState } from 'react'

import { FormErrorAlert } from '@/features/identity/components/FormErrorAlert'
import { orderKeys } from '@/features/orders/hooks/orderKeys'
import { usePayOrderMutation } from '@/features/orders/hooks/useOrders'
import type { OrderDetail } from '@/features/orders/types/order'
import { formatCountdown } from '@/features/orders/utils/payment'
import { PrimaryButton } from '@/shared/ui/PrimaryButton'

type PaymentOrder = Pick<
  OrderDetail,
  'canPay' | 'id' | 'needsRefund' | 'paymentExpiresAt' | 'paymentMethod' | 'paymentStatus' | 'status'
>

/** Thời gian còn lại tới hạn; cập nhật mỗi giây và gọi `onExpired` đúng một lần khi hết hạn. */
function useCountdown(expiresAt: string | null, onExpired: () => void): number | null {
  const deadline = expiresAt ? Date.parse(expiresAt) : null
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    if (deadline === null) return
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [deadline])

  const remaining = deadline === null ? null : deadline - now

  const expired = remaining !== null && remaining <= 0

  useEffect(() => {
    if (expired) onExpired()
  }, [expired, onExpired])

  return remaining
}

const noticeStyle = {
  borderRadius: 'xl',
  fontSize: 'sm',
  p: '3',
} as const

/** Nút thanh toán (lại) VNPay kèm đếm ngược, và các ghi chú trạng thái thanh toán của đơn. */
export function OrderPaymentActions({ order }: { order: PaymentOrder }) {
  const queryClient = useQueryClient()
  const pay = usePayOrderMutation()
  const orderId = order.id
  const refreshOrder = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: orderKeys.detail(orderId) })
  }, [orderId, queryClient])
  const remaining = useCountdown(order.canPay ? order.paymentExpiresAt : null, refreshOrder)

  const awaitingPayment = order.paymentMethod === 'VNPAY' && order.status === 'PENDING' && order.paymentStatus === 'UNPAID'

  if (order.needsRefund) {
    return (
      <Box bg="accent.peach" color="accent.onPeach" role="status" {...noticeStyle}>
        Đơn đã huỷ nhưng BloomCraft đã nhận thanh toán của bạn. Chúng tôi sẽ hoàn tiền sớm, bạn không cần làm gì thêm.
      </Box>
    )
  }

  if (!awaitingPayment) return null

  if (!order.canPay || (remaining !== null && remaining <= 0)) {
    return (
      <Box bg="background.secondary" color="text.body" role="status" {...noticeStyle}>
        Đơn đã quá hạn thanh toán 15 phút và đang được huỷ. Nếu bạn vừa thanh toán thành công, kết quả sẽ được cập nhật ngay
        khi VNPay xác nhận.
      </Box>
    )
  }

  return (
    <Box bg="background.secondary" borderRadius="xl" p="3">
      <Text color="text.heading" fontSize="sm" fontWeight="semibold">
        Đơn đang chờ thanh toán
      </Text>
      <Text color="text.body" fontSize="sm" mt="1">
        Còn lại{' '}
        <Text as="span" color="primary.main" fontVariantNumeric="tabular-nums" fontWeight="semibold">
          {remaining === null ? '--:--' : formatCountdown(remaining)}
        </Text>{' '}
        để thanh toán, quá hạn đơn sẽ tự huỷ.
      </Text>
      {pay.error ? (
        <Box mt="3">
          <FormErrorAlert message={pay.error.message} />
        </Box>
      ) : null}
      <PrimaryButton
        loading={pay.isPending}
        loadingText="Đang chuyển tới VNPay…"
        mt="3"
        onClick={() => pay.mutate(order.id, { onSuccess: (link) => window.location.assign(link.paymentUrl) })}
        w="full"
      >
        Thanh toán qua VNPay
      </PrimaryButton>
    </Box>
  )
}
