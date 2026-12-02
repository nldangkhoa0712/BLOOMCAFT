import { Box, Heading, HStack, Text } from '@chakra-ui/react'
import { Link, useSearchParams } from 'react-router-dom'

import { Pagination } from '@/features/catalog/components/Pagination'
import { ProductImagePlaceholder } from '@/features/catalog/components/ProductCard'
import { OrderStatusBadge } from '@/features/orders/components/OrderStatusBadge'
import { useOrdersQuery } from '@/features/orders/hooks/useOrders'
import type { OrderSummary } from '@/features/orders/types/order'
import { formatDateOnly, formatDateTime } from '@/shared/lib/formatDate'
import { formatVnd } from '@/shared/lib/formatPrice'
import { PrimaryButton } from '@/shared/ui/PrimaryButton'

const linkClass =
  'font-heading text-lg font-semibold text-text-heading no-underline hover:text-primary-main focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-main'

function parsePage(value: string | null): number {
  const page = Number(value)
  return Number.isInteger(page) && page >= 1 ? page : 1
}

function OrderCard({ order }: { order: OrderSummary }) {
  return (
    <Box
      as="li"
      bg="surface.card"
      borderColor="border.default"
      borderRadius="2xl"
      borderWidth="1px"
      p={{ base: '4', md: '5' }}
    >
      <HStack flexWrap="wrap" gap="3" justify="space-between">
        <Box>
          <Link className={linkClass} to={`/account/orders/${order.id}`}>
            {order.orderNumber}
          </Link>
          <Text color="text.muted" fontSize="sm">
            Đặt lúc {formatDateTime(order.createdAt)}
          </Text>
        </Box>
        <OrderStatusBadge status={order.status} />
      </HStack>

      <HStack flexWrap="wrap" gap="4" justify="space-between" mt="4">
        <HStack gap="2">
          {order.previewItems.map((item, index) => (
            <Box
              aspectRatio="1 / 1"
              borderColor="border.default"
              borderRadius="lg"
              borderWidth="1px"
              key={`${item.name}-${index}`}
              overflow="hidden"
              w="14"
            >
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
          ))}
        </HStack>
        <Box textAlign={{ sm: 'right' }}>
          <Text color="text.muted" fontSize="sm">
            {order.itemCount} sản phẩm · Giao ngày {formatDateOnly(order.deliveryDate)}
          </Text>
          <Text color="primary.main" fontWeight="semibold">
            {formatVnd(order.totalAmount)}
          </Text>
          {order.needsRefund ? (
            <Text color="text.muted" fontSize="xs">
              Đã thanh toán, đang chờ hoàn tiền
            </Text>
          ) : order.paymentMethod === 'VNPAY' && order.status === 'PENDING' && order.paymentStatus === 'UNPAID' ? (
            <Text color="text.muted" fontSize="xs">
              Chờ thanh toán VNPay
            </Text>
          ) : null}
        </Box>
      </HStack>
    </Box>
  )
}

export function OrdersPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const page = parsePage(searchParams.get('page'))
  const ordersQuery = useOrdersQuery(page)

  if (ordersQuery.isPending) {
    return (
      <Box aria-label="Đang tải đơn hàng" py="16" role="status" textAlign="center">
        <Text color="text.muted">Đang tải đơn hàng...</Text>
      </Box>
    )
  }

  if (ordersQuery.isError) {
    return (
      <Box py="16" role="alert" textAlign="center">
        <Heading as="h1" color="text.heading" size="2xl">
          Không tải được đơn hàng
        </Heading>
        <Text color="text.muted" mt="2">
          {ordersQuery.error.message}
        </Text>
        <PrimaryButton mt="6" onClick={() => ordersQuery.refetch()}>
          Thử lại
        </PrimaryButton>
      </Box>
    )
  }

  if (!ordersQuery.data) return null
  const { meta, orders } = ordersQuery.data

  return (
    <Box as="section" py={{ base: '8', md: '12' }}>
      <Heading as="h1" color="text.heading" mb="8" size={{ base: '3xl', md: '4xl' }}>
        Đơn hàng của tôi
      </Heading>

      {orders.length === 0 ? (
        <Box py={{ base: '8', md: '12' }} textAlign="center">
          <Text color="text.muted">Bạn chưa có đơn hàng nào.</Text>
          <PrimaryButton asChild mt="6" size="lg">
            <Link to="/products">Khám phá sản phẩm</Link>
          </PrimaryButton>
        </Box>
      ) : (
        <>
          <Box
            aria-busy={ordersQuery.isPlaceholderData}
            as="ul"
            display="grid"
            gap="4"
            listStyleType="none"
            m="0"
            opacity={ordersQuery.isPlaceholderData ? 0.6 : 1}
            p="0"
          >
            {orders.map((order) => (
              <OrderCard key={order.id} order={order} />
            ))}
          </Box>
          <Box mt="8">
            <Pagination
              meta={meta}
              onPageChange={(nextPage) => {
                setSearchParams(nextPage === 1 ? {} : { page: String(nextPage) })
                window.scrollTo({ top: 0 })
              }}
            />
          </Box>
        </>
      )}
    </Box>
  )
}
