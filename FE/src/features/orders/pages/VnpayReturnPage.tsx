import { Box, Button, Heading, Text, type ButtonProps } from '@chakra-ui/react'
import { CheckCircle2, Clock, TriangleAlert } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'

import { FormErrorAlert } from '@/features/identity/components/FormErrorAlert'
import { useConfirmVnpayReturnMutation } from '@/features/orders/hooks/useOrders'
import { paymentResultCopy, vnpayParamsFrom, type PaymentResultCopy } from '@/features/orders/utils/payment'
import { PrimaryButton } from '@/shared/ui/PrimaryButton'

const toneStyles: Record<PaymentResultCopy['tone'], { bg: string; color: string }> = {
  neutral: { bg: 'background.secondary', color: 'text.heading' },
  success: { bg: 'accent.sage', color: 'accent.onSage' },
  warning: { bg: 'accent.peach', color: 'accent.onPeach' },
}

const secondaryButton: ButtonProps = {
  _hover: { bg: 'accent.peach', color: 'accent.onPeach' },
  borderColor: 'border.default',
  color: 'text.body',
  variant: 'outline',
}

function ToneIcon({ tone }: { tone: PaymentResultCopy['tone'] }) {
  const Icon = tone === 'success' ? CheckCircle2 : tone === 'warning' ? TriangleAlert : Clock
  return <Icon aria-hidden size={28} />
}

/**
 * Trang VNPay đưa khách về sau khi trả tiền. Trang chỉ báo dữ liệu VNPay gửi về cho BE: BE kiểm tra chữ ký
 * và hỏi lại VNPay rồi mới ghi đã thanh toán, nên không tin bất cứ kết quả nào đọc trực tiếp từ đường dẫn.
 */
export function VnpayReturnPage() {
  const [searchParams] = useSearchParams()
  const confirm = useConfirmVnpayReturnMutation()
  const started = useRef(false)
  // Chụp tham số một lần khi vào trang: không đổi trong vòng đời trang.
  const [params] = useState(() => vnpayParamsFrom(searchParams))
  const hasParams = Object.keys(params).length > 0
  const { mutate } = confirm

  useEffect(() => {
    // Chỉ gửi một lần: StrictMode chạy effect hai lần ở môi trường phát triển.
    if (started.current || !hasParams) return
    started.current = true
    mutate(params)
  }, [hasParams, mutate, params])

  const result = confirm.data
  const copy = result ? paymentResultCopy(result.outcome) : null
  const tone = copy ? toneStyles[copy.tone] : null

  return (
    <Box as="section" mx="auto" maxW="xl" py={{ base: '10', md: '16' }}>
      <Box
        bg="surface.card"
        borderColor="border.default"
        borderRadius="2xl"
        borderWidth="1px"
        p={{ base: '6', md: '8' }}
        textAlign="center"
      >
        {!hasParams ? (
          <>
            <Heading as="h1" color="text.heading" size="2xl">
              Không có dữ liệu thanh toán
            </Heading>
            <Text color="text.muted" mt="2">
              Trang này chỉ dùng khi bạn quay về từ cổng thanh toán VNPay.
            </Text>
            <PrimaryButton asChild mt="6">
              <Link to="/account/orders">Xem đơn hàng của tôi</Link>
            </PrimaryButton>
          </>
        ) : confirm.isError ? (
          <>
            <Heading as="h1" color="text.heading" size="2xl">
              Chưa xác nhận được thanh toán
            </Heading>
            <Box mt="4" textAlign="left">
              <FormErrorAlert message={confirm.error.message} />
            </Box>
            <Text color="text.muted" mt="3">
              Nếu bạn đã thanh toán thành công, đừng thanh toán lại. Hãy kiểm tra trong danh sách đơn hàng.
            </Text>
            <Box display="flex" flexWrap="wrap" gap="3" justifyContent="center" mt="6">
              <PrimaryButton onClick={() => mutate(params)}>Thử lại</PrimaryButton>
              <Button asChild {...secondaryButton}>
                <Link to="/account/orders">Xem đơn hàng của tôi</Link>
              </Button>
            </Box>
          </>
        ) : copy && tone && result ? (
          <>
            <Box
              alignItems="center"
              bg={tone.bg}
              borderRadius="full"
              color={tone.color}
              display="inline-flex"
              h="14"
              justifyContent="center"
              w="14"
            >
              <ToneIcon tone={copy.tone} />
            </Box>
            <Heading aria-live="polite" as="h1" color="text.heading" mt="4" size="2xl">
              {copy.title}
            </Heading>
            <Text color="text.muted" mt="2">
              Đơn hàng {result.orderNumber}
            </Text>
            <Text color="text.body" mt="3">
              {copy.description}
            </Text>
            <Box display="flex" flexWrap="wrap" gap="3" justifyContent="center" mt="6">
              <PrimaryButton asChild>
                <Link replace to={`/account/orders/${result.orderId}`}>
                  Xem đơn hàng
                </Link>
              </PrimaryButton>
              {result.outcome === 'FAILED' ? (
                <Button asChild {...secondaryButton}>
                  <Link to="/products">Tiếp tục mua sắm</Link>
                </Button>
              ) : null}
            </Box>
          </>
        ) : (
          <Box aria-label="Đang xác nhận thanh toán" py="8" role="status">
            <Text color="text.muted">Đang xác nhận thanh toán với VNPay, vui lòng không đóng trang...</Text>
          </Box>
        )}
      </Box>
    </Box>
  )
}
