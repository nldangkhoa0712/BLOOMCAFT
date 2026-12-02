import { Box, Button, Heading, HStack, Text } from '@chakra-ui/react'
import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'

import { formatAddressLine } from '@/features/addresses/utils/formatAddress'
import { CancelOrderDialog } from '@/features/admin/components/CancelOrderDialog'
import { ConfirmDialog } from '@/features/admin/components/ConfirmDialog'
import { EditOrderDeliveryDialog } from '@/features/admin/components/EditOrderDeliveryDialog'
import { RefundOrderDialog } from '@/features/admin/components/RefundOrderDialog'
import {
  useAdminOrderQuery,
  useRefundOrderMutation,
  useUpdateOrderDeliveryMutation,
  useUpdateOrderStatusMutation,
} from '@/features/admin/hooks/useAdminOrders'
import {
  isDeliveryEditEntry,
  orderActionDescription,
  orderActionLabels,
} from '@/features/admin/utils/adminOrderHelpers'
import { ProductImagePlaceholder } from '@/features/catalog/components/ProductCard'
import { FormErrorAlert } from '@/features/identity/components/FormErrorAlert'
import { OrderStatusBadge } from '@/features/orders/components/OrderStatusBadge'
import { orderStatusLabels, paymentMethodLabels } from '@/features/orders/utils/orderStatus'
import { paymentStatusText } from '@/features/orders/utils/payment'
import { normalizeApiError } from '@/shared/api/errors'
import { formatDateOnly, formatDateTime } from '@/shared/lib/formatDate'
import { formatVnd } from '@/shared/lib/formatPrice'
import { PrimaryButton } from '@/shared/ui/PrimaryButton'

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

const cardProps = {
  bg: 'surface.card',
  borderColor: 'border.default',
  borderRadius: 'xl',
  borderWidth: '1px',
} as const

export function AdminOrderDetailPage() {
  const { orderId = '' } = useParams()
  const orderQuery = useAdminOrderQuery(orderId)
  const updateStatus = useUpdateOrderStatusMutation(orderId)
  const updateDelivery = useUpdateOrderDeliveryMutation(orderId)
  const refund = useRefundOrderMutation(orderId)
  const [confirmRefund, setConfirmRefund] = useState(false)
  const [confirmNext, setConfirmNext] = useState(false)
  const [confirmCancel, setConfirmCancel] = useState(false)
  const [editDelivery, setEditDelivery] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)

  if (orderQuery.isPending) {
    return (
      <Text color="text.muted" py="16" role="status" textAlign="center">
        Đang tải đơn hàng…
      </Text>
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
            <Link to="/admin/orders">Về danh sách đơn hàng</Link>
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

  const { canCancel, next } = order.transitions
  const isCod = order.paymentMethod === 'COD'
  const shippingIsFree = Number(order.shippingFee) === 0
  const busy = updateStatus.isPending
  // Đơn VNPay chưa trả tiền thì BE chặn xác nhận: ẩn nút và giải thích thay vì để bấm rồi báo lỗi.
  const waitingForPayment = order.paymentMethod === 'VNPAY' && order.paymentStatus !== 'PAID' && next === 'CONFIRMED'

  function resetFeedback() {
    updateStatus.reset()
    refund.reset()
    setNotice(null)
  }

  function submitStatus(payload: Parameters<typeof updateStatus.mutate>[0], successMessage: string) {
    updateStatus.mutate(payload, {
      onSettled: () => {
        setConfirmNext(false)
        setConfirmCancel(false)
      },
      onSuccess: () => setNotice(successMessage),
    })
  }

  return (
    <Box as="section">
      <Link
        className="mb-4 inline-block text-sm text-text-muted no-underline hover:text-primary-main focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-main"
        to="/admin/orders"
      >
        ← Danh sách đơn hàng
      </Link>

      <HStack flexWrap="wrap" gap="3" justify="space-between" mb="6">
        <Box>
          <Heading as="h1" color="text.heading" size="2xl">
            Đơn hàng {order.orderNumber}
          </Heading>
          <Text color="text.muted" fontSize="sm" mt="1">
            Đặt lúc {formatDateTime(order.createdAt)}
          </Text>
        </Box>
        <OrderStatusBadge status={order.status} />
      </HStack>

      <Box aria-live="polite" role="status">
        {notice ? (
          <Text bg="accent.sage" borderRadius="lg" color="accent.onSage" fontSize="sm" mb="4" p="3">
            {notice}
          </Text>
        ) : null}
      </Box>
      {updateStatus.error ? (
        <Box mb="4">
          <FormErrorAlert message={updateStatus.error.message} />
        </Box>
      ) : null}
      {refund.error ? (
        <Box mb="4">
          <FormErrorAlert message={refund.error.message} />
        </Box>
      ) : null}

      <Box
        alignItems="start"
        display="grid"
        gap={{ base: '6', lg: '8' }}
        gridTemplateColumns={{ base: '1fr', lg: 'minmax(0, 1fr) 22rem' }}
      >
        <Box display="grid" gap="6">
          <Box {...cardProps} aria-labelledby="admin-order-items" as="section" p={{ base: '4', md: '6' }}>
            <Heading as="h2" color="text.heading" id="admin-order-items" size="lg">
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
                          Bó hoa thiết kế bằng AI: chuẩn bị nguyên liệu
                        </Text>
                        <Box as="ul" color="text.body" fontSize="sm" m="0" pl="4">
                          {(item.ingredients ?? []).map((ingredient) => (
                            <li key={ingredient.name}>
                              {ingredient.name}:{' '}
                              {Number(ingredient.quantity).toLocaleString('vi-VN', { maximumFractionDigits: 3 })}{' '}
                              {ingredient.unit}
                            </li>
                          ))}
                        </Box>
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

          {order.status !== 'PENDING' && order.status !== 'CANCELLED' ? (
            <Text color="text.muted" fontSize="sm">
              Hành trình làm hoa của đơn này:{' '}
              <Link className="text-primary-main underline" to={`/admin/journeys?search=${encodeURIComponent(order.orderNumber)}`}>
                xem các bó hoa
              </Link>
            </Text>
          ) : null}

          <Box {...cardProps} aria-labelledby="admin-order-history" as="section" p={{ base: '4', md: '6' }}>
            <Heading as="h2" color="text.heading" id="admin-order-history" size="lg">
              Lịch sử trạng thái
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
                    {isDeliveryEditEntry(entry)
                      ? `Ghi chú đơn hàng (${orderStatusLabels[entry.toStatus]})`
                      : `${entry.fromStatus ? `${orderStatusLabels[entry.fromStatus]} → ` : ''}${orderStatusLabels[entry.toStatus]}`}
                  </Text>
                  <Text color="text.muted" fontSize="sm">
                    {formatDateTime(entry.createdAt)} · {entry.changedBy ? entry.changedBy.fullName : 'Hệ thống'}
                  </Text>
                  {entry.reason ? (
                    <Text color="text.body" fontSize="sm">
                      {isDeliveryEditEntry(entry) ? entry.reason : `Lý do: ${entry.reason}`}
                    </Text>
                  ) : null}
                </Box>
              ))}
            </Box>
          </Box>
        </Box>

        <Box display="grid" gap="6">
          <Box {...cardProps} aria-labelledby="admin-order-actions" as="section" p="5">
            <Heading as="h2" color="text.heading" id="admin-order-actions" size="lg">
              Xử lý đơn
            </Heading>
            {next === null && !canCancel ? (
              <Text color="text.muted" fontSize="sm" mt="3">
                Đơn hàng đã ở trạng thái cuối, không còn thao tác nào.
              </Text>
            ) : (
              <Box display="grid" gap="3" mt="4">
                {waitingForPayment ? (
                  <Text bg="background.secondary" borderRadius="lg" color="text.body" fontSize="sm" p="3" role="status">
                    Đơn thanh toán VNPay, đang chờ khách thanh toán. Chỉ xác nhận được sau khi khách thanh toán thành
                    công; quá 15 phút chưa trả thì đơn tự huỷ.
                  </Text>
                ) : next && next !== 'CANCELLED' ? (
                  <PrimaryButton
                    disabled={busy}
                    onClick={() => {
                      resetFeedback()
                      setConfirmNext(true)
                    }}
                    w="full"
                  >
                    {orderActionLabels[next]}
                  </PrimaryButton>
                ) : null}
                {canCancel ? (
                  <Button
                    borderColor="border.default"
                    color="text.body"
                    disabled={busy}
                    onClick={() => {
                      resetFeedback()
                      setConfirmCancel(true)
                    }}
                    variant="outline"
                    w="full"
                    _hover={{ bg: 'accent.peach', color: 'accent.onPeach' }}
                  >
                    Huỷ đơn
                  </Button>
                ) : (
                  <Text color="text.muted" fontSize="xs">
                    Không thể huỷ đơn từ trạng thái này.
                  </Text>
                )}
              </Box>
            )}
          </Box>

          <Box {...cardProps} aria-labelledby="admin-order-customer" as="section" p="5">
            <Heading as="h2" color="text.heading" id="admin-order-customer" size="lg">
              Khách hàng và giao hàng
            </Heading>
            <Box display="grid" gap="3" mt="4">
              <InfoRow label="Tài khoản" value={`${order.customer.fullName} · ${order.customer.email}`} />
              <InfoRow label="Người nhận" value={`${order.recipientName} · ${order.recipientPhone}`} />
              <InfoRow label="Địa chỉ" value={formatAddressLine(order.shippingAddress)} />
              <InfoRow label="Ngày giao" value={formatDateOnly(order.deliveryDate)} />
              {order.deliveryNote ? <InfoRow label="Ghi chú" value={order.deliveryNote} /> : null}
            </Box>
            {order.canEditDelivery ? (
              <Button
                borderColor="border.default"
                color="text.body"
                mt="4"
                onClick={() => {
                  resetFeedback()
                  setEditDelivery(true)
                }}
                size="sm"
                variant="outline"
                w="full"
                _hover={{ bg: 'primary.soft', color: 'primary.onSoft' }}
              >
                Sửa địa chỉ / ngày giao
              </Button>
            ) : (
              <Text color="text.muted" fontSize="xs" mt="4">
                Không thể sửa địa chỉ hoặc ngày giao khi đơn đã giao, hoàn thành hoặc đã huỷ.
              </Text>
            )}
          </Box>

          <Box {...cardProps} aria-labelledby="admin-order-payment" as="section" p="5">
            <Heading as="h2" color="text.heading" id="admin-order-payment" size="lg">
              Thanh toán
            </Heading>
            <Box display="grid" gap="3" mt="4">
              <InfoRow label="Hình thức" value={paymentMethodLabels[order.paymentMethod]} />
              <InfoRow label="Trạng thái" value={paymentStatusText(order)} />
            </Box>
            {order.needsRefund ? (
              <Box bg="accent.peach" borderRadius="lg" color="accent.onPeach" mt="4" p="3" role="status">
                <Text fontSize="sm" fontWeight="semibold">
                  Cần hoàn tiền cho khách
                </Text>
                <Text fontSize="sm" mt="1">
                  Đơn đã huỷ nhưng khách đã thanh toán {formatVnd(order.totalAmount)}. Hoàn tiền cho khách rồi xác nhận
                  tại đây.
                </Text>
                <PrimaryButton
                  disabled={refund.isPending}
                  mt="3"
                  onClick={() => {
                    resetFeedback()
                    setConfirmRefund(true)
                  }}
                  size="sm"
                  w="full"
                >
                  Xác nhận đã hoàn tiền
                </PrimaryButton>
              </Box>
            ) : null}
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
        </Box>
      </Box>

      {next && next !== 'CANCELLED' ? (
        <ConfirmDialog
          confirmLabel={orderActionLabels[next]}
          description={orderActionDescription(next, isCod)}
          loading={busy}
          onCancel={() => setConfirmNext(false)}
          onConfirm={() => submitStatus({ status: next }, `Đơn ${order.orderNumber} đã chuyển sang bước tiếp theo.`)}
          open={confirmNext}
          title={`${orderActionLabels[next]} cho đơn ${order.orderNumber}?`}
        />
      ) : null}

      {order.canEditDelivery ? (
        <EditOrderDeliveryDialog
          onClose={() => setEditDelivery(false)}
          onSubmit={async (payload) => {
            await updateDelivery.mutateAsync(payload)
            setEditDelivery(false)
            setNotice(`Đã cập nhật thông tin giao của đơn ${order.orderNumber}.`)
          }}
          open={editDelivery}
          order={order}
        />
      ) : null}

      {order.needsRefund ? (
        <RefundOrderDialog
          loading={refund.isPending}
          onCancel={() => setConfirmRefund(false)}
          onConfirm={(reason) =>
            refund.mutate(reason === '' ? {} : { reason }, {
              onSettled: () => setConfirmRefund(false),
              onSuccess: () => setNotice(`Đã ghi nhận hoàn tiền cho đơn ${order.orderNumber}.`),
            })
          }
          open={confirmRefund}
          orderNumber={order.orderNumber}
          totalAmount={order.totalAmount}
        />
      ) : null}

      <CancelOrderDialog
        loading={busy}
        onCancel={() => setConfirmCancel(false)}
        onConfirm={(reason) => submitStatus({ reason, status: 'CANCELLED' }, `Đã huỷ đơn ${order.orderNumber}.`)}
        open={confirmCancel}
        orderNumber={order.orderNumber}
      />
    </Box>
  )
}
