import { Box, Button, Heading, HStack, Text } from '@chakra-ui/react'
import { CheckCircle2 } from 'lucide-react'
import { useState } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'

import { ConfirmDialog } from '@/features/admin/components/ConfirmDialog'
import { formatAddressLine } from '@/features/addresses/utils/formatAddress'
import { ProductImagePlaceholder } from '@/features/catalog/components/ProductCard'
import { CustomerJourneyTimeline } from '@/features/fulfillment/components/CustomerJourneyTimeline'
import { FormErrorAlert } from '@/features/identity/components/FormErrorAlert'
import { OrderStatusBadge } from '@/features/orders/components/OrderStatusBadge'
import { useCancelOrderMutation, useOrderQuery } from '@/features/orders/hooks/useOrders'
import { OrderPaymentActions } from '@/features/orders/components/OrderPaymentActions'
import { orderStatusLabels, paymentMethodLabels } from '@/features/orders/utils/orderStatus'
import { paymentStatusText } from '@/features/orders/utils/payment'
import { normalizeApiError } from '@/shared/api/errors'
import { formatDateOnly, formatDateTime } from '@/shared/lib/formatDate'
import { formatVnd } from '@/shared/lib/formatPrice'
import { PrimaryButton } from '@/shared/ui/PrimaryButton'

function isJustPlaced(state: unknown): boolean {
  return typeof state === 'object' && state !== null && 'justPlaced' in state && state.justPlaced === true
}

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <Box>
      <Text color="text.muted" fontSize="sm">
        {label}
      </Text>
      <Text color="text.body">{value}</Text>
    </Box>
  )
}

export function OrderDetailPage() {
  const { orderId = '' } = useParams()
  const location = useLocation()
  const orderQuery = useOrderQuery(orderId)
  const cancelOrder = useCancelOrderMutation()
  const [confirmCancel, setConfirmCancel] = useState(false)

  if (orderQuery.isPending) {
    return (
      <Box aria-label="Đang tải đơn hàng" py="16" role="status" textAlign="center">
        <Text color="text.muted">Đang tải đơn hàng...</Text>
      </Box>
    )
  }

  if (orderQuery.isError) {
    const notFound = normalizeApiError(orderQuery.error).code === 'ORDER_NOT_FOUND'

    return (
      <Box py="16" role="alert" textAlign="center">
        <Heading as="h1" color="text.heading" size="2xl">
          {notFound ? 'Không tìm thấy đơn hàng' : 'Không tải được đơn hàng'}
        </Heading>
        <Text color="text.muted" mt="2">
          {orderQuery.error.message}
        </Text>
        {notFound ? (
          <PrimaryButton asChild mt="6">
            <Link to="/account/orders">Về danh sách đơn hàng</Link>
          </PrimaryButton>
        ) : (
          <PrimaryButton mt="6" onClick={() => orderQuery.refetch()}>
            Thử lại
          </PrimaryButton>
        )}
      </Box>
    )
  }

  const order = orderQuery.data
  if (!order) return null

  const justPlaced = isJustPlaced(location.state) && order.status === 'PENDING'
  const shippingIsFree = Number(order.shippingFee) === 0

  return (
    <Box as="section" py={{ base: '8', md: '12' }}>
      <Link
        className="mb-4 inline-block text-sm text-text-muted no-underline hover:text-primary-main focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-main"
        to="/account/orders"
      >
        ← Đơn hàng của tôi
      </Link>

      {justPlaced ? (
        <Box
          aria-live="polite"
          bg="accent.sage"
          borderRadius="2xl"
          color="accent.onSage"
          display="flex"
          gap="3"
          mb="6"
          p="4"
          role="status"
        >
          <CheckCircle2 aria-hidden className="mt-0.5 shrink-0" size={20} />
          <Box>
            <Text fontWeight="semibold">Đặt hàng thành công!</Text>
            <Text fontSize="sm">
              {order.paymentMethod === 'VNPAY'
                ? 'Cảm ơn bạn. Hãy hoàn tất thanh toán VNPay trong 15 phút để BloomCraft xác nhận đơn hàng.'
                : 'Cảm ơn bạn. BloomCraft sẽ sớm xác nhận đơn hàng. Bạn thanh toán khi nhận hàng.'}
            </Text>
          </Box>
        </Box>
      ) : null}

      <HStack flexWrap="wrap" gap="3" justify="space-between" mb="6">
        <Box>
          <Heading as="h1" color="text.heading" size={{ base: '2xl', md: '3xl' }}>
            Đơn hàng {order.orderNumber}
          </Heading>
          <Text color="text.muted" fontSize="sm" mt="1">
            Đặt lúc {formatDateTime(order.createdAt)}
          </Text>
        </Box>
        <OrderStatusBadge status={order.status} />
      </HStack>

      {cancelOrder.error ? (
        <Box mb="4">
          <FormErrorAlert message={cancelOrder.error.message} />
        </Box>
      ) : null}

      <Box
        alignItems="start"
        display="grid"
        gap={{ base: '6', lg: '8' }}
        gridTemplateColumns={{ base: '1fr', lg: 'minmax(0, 1fr) 22rem' }}
      >
        <Box display="grid" gap="6">
          <Box
            as="section"
            aria-labelledby="order-items-heading"
            bg="surface.card"
            borderColor="border.default"
            borderRadius="2xl"
            borderWidth="1px"
            p={{ base: '4', md: '6' }}
          >
            <Heading as="h2" color="text.heading" id="order-items-heading" size="lg">
              Sản phẩm
            </Heading>
            <Box as="ul" display="grid" gap="4" listStyleType="none" m="0" mt="4" p="0">
              {order.items.map((item, index) => (
                <Box
                  as="li"
                  display="grid"
                  gap="3"
                  gridTemplateColumns="4rem 1fr auto"
                  key={`${item.productId ?? 'item'}-${index}`}
                >
                  <Box aspectRatio="1 / 1" borderRadius="lg" overflow="hidden">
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
                  <Box minW="0">
                    <Text color="text.heading" fontWeight="medium">
                      {item.name}
                    </Text>
                    <Text color="text.muted" fontSize="sm">
                      {formatVnd(item.unitPrice)} × {item.quantity}
                    </Text>
                    {item.itemType === 'CUSTOM' ? (
                      <Box mt="2">
                        <Text color="primary.main" fontSize="xs" fontWeight="semibold">
                          Bó hoa thiết kế bằng AI
                        </Text>
                        {item.ingredients ? (
                          <Text color="text.muted" fontSize="sm">
                            {item.ingredients
                              .map(
                                (ingredient) =>
                                  `${ingredient.name} ${Number(ingredient.quantity).toLocaleString('vi-VN', { maximumFractionDigits: 3 })} ${ingredient.unit}`,
                              )
                              .join(' · ')}
                          </Text>
                        ) : null}
                        {item.design?.explanation ? (
                          <Text color="text.body" fontSize="sm" mt="2" whiteSpace="pre-wrap">
                            {item.design.explanation}
                          </Text>
                        ) : null}
                        {item.design?.materialCost && item.design.laborCost ? (
                          <Text color="text.muted" fontSize="sm" mt="1">
                            Nguyên liệu {formatVnd(item.design.materialCost)} · công chế tác {formatVnd(item.design.laborCost)}
                          </Text>
                        ) : null}
                        {item.designId ? (
                          <Link className="text-sm text-primary-main underline" to={`/designer/${item.designId}`}>
                            Xem thiết kế
                          </Link>
                        ) : null}
                      </Box>
                    ) : null}
                  </Box>
                  <Text color="text.heading" fontWeight="semibold">
                    {formatVnd(item.lineTotal)}
                  </Text>
                </Box>
              ))}
            </Box>
          </Box>

          <CustomerJourneyTimeline journeys={order.journeys} />

          <Box
            as="section"
            aria-labelledby="order-history-heading"
            bg="surface.card"
            borderColor="border.default"
            borderRadius="2xl"
            borderWidth="1px"
            p={{ base: '4', md: '6' }}
          >
            <Heading as="h2" color="text.heading" id="order-history-heading" size="lg">
              Tiến trình đơn hàng
            </Heading>
            <Box as="ol" display="grid" gap="4" listStyleType="none" m="0" mt="4" p="0">
              {order.history.map((entry, index) => (
                <Box
                  as="li"
                  borderColor={index === order.history.length - 1 ? 'primary.main' : 'border.default'}
                  borderLeftWidth="2px"
                  key={`${entry.toStatus}-${entry.createdAt}`}
                  pl="4"
                >
                  <Text color="text.heading" fontWeight="semibold">
                    {orderStatusLabels[entry.toStatus]}
                  </Text>
                  <Text color="text.muted" fontSize="sm">
                    {formatDateTime(entry.createdAt)}
                  </Text>
                  {entry.reason ? (
                    <Text color="text.body" fontSize="sm">
                      {entry.reason}
                    </Text>
                  ) : null}
                </Box>
              ))}
            </Box>
          </Box>
        </Box>

        <Box display="grid" gap="6">
          <Box
            as="section"
            aria-labelledby="order-shipping-heading"
            bg="surface.card"
            borderColor="border.default"
            borderRadius="2xl"
            borderWidth="1px"
            p="5"
          >
            <Heading as="h2" color="text.heading" id="order-shipping-heading" size="lg">
              Giao hàng
            </Heading>
            <Box display="grid" gap="3" mt="4">
              <InfoRow label="Người nhận" value={`${order.recipientName} · ${order.recipientPhone}`} />
              <InfoRow label="Địa chỉ" value={formatAddressLine(order.shippingAddress)} />
              <InfoRow label="Ngày giao" value={formatDateOnly(order.deliveryDate)} />
              {order.deliveryNote ? <InfoRow label="Ghi chú" value={order.deliveryNote} /> : null}
            </Box>
          </Box>

          <Box
            as="section"
            aria-labelledby="order-payment-heading"
            bg="surface.card"
            borderColor="border.default"
            borderRadius="2xl"
            borderWidth="1px"
            p="5"
          >
            <Heading as="h2" color="text.heading" id="order-payment-heading" size="lg">
              Thanh toán
            </Heading>
            <Box display="grid" gap="3" mt="4">
              <InfoRow label="Hình thức" value={paymentMethodLabels[order.paymentMethod]} />
              <InfoRow label="Trạng thái" value={paymentStatusText(order)} />
            </Box>
            <Box mt="4">
              <OrderPaymentActions order={order} />
            </Box>
            <Box borderColor="border.default" borderTopWidth="1px" mt="4" pt="4">
              <HStack justify="space-between">
                <Text color="text.body">Tạm tính</Text>
                <Text color="text.heading">{formatVnd(order.subtotal)}</Text>
              </HStack>
              <HStack justify="space-between" mt="2">
                <Text color="text.body">Phí vận chuyển</Text>
                <Text color="text.heading">{shippingIsFree ? 'Miễn phí' : formatVnd(order.shippingFee)}</Text>
              </HStack>
              {Number(order.discountAmount) > 0 ? (
                <HStack justify="space-between" mt="2">
                  <Text color="text.body">Giảm giá</Text>
                  <Text color="text.heading">-{formatVnd(order.discountAmount)}</Text>
                </HStack>
              ) : null}
              <HStack justify="space-between" mt="3">
                <Text color="text.heading" fontWeight="semibold">
                  Tổng cộng
                </Text>
                <Text color="primary.main" fontSize="lg" fontWeight="semibold">
                  {formatVnd(order.totalAmount)}
                </Text>
              </HStack>
            </Box>
          </Box>

          {order.canCancel ? (
            <Button
              borderColor="border.default"
              color="text.body"
              disabled={cancelOrder.isPending}
              onClick={() => {
                cancelOrder.reset()
                setConfirmCancel(true)
              }}
              variant="outline"
              _hover={{ bg: 'accent.peach', color: 'accent.onPeach' }}
            >
              Huỷ đơn hàng
            </Button>
          ) : null}
        </Box>
      </Box>

      <ConfirmDialog
        confirmLabel="Huỷ đơn hàng"
        description="Đơn hàng sẽ bị huỷ và số lượng sản phẩm đã giữ sẽ được trả lại kho. Bạn không thể hoàn tác thao tác này."
        loading={cancelOrder.isPending}
        onCancel={() => setConfirmCancel(false)}
        onConfirm={() => cancelOrder.mutate(order.id, { onSettled: () => setConfirmCancel(false) })}
        open={confirmCancel}
        title="Huỷ đơn hàng này?"
      />
    </Box>
  )
}
