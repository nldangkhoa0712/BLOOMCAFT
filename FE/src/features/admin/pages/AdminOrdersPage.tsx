import { Box, Button, chakra, Heading, Input, Table, Text } from '@chakra-ui/react'
import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'

import { AdminSelect } from '@/features/admin/components/AdminSelect'
import { useAdminOrdersQuery } from '@/features/admin/hooks/useAdminOrders'
import {
  hasOrderFilters,
  isDeliveryRangeInvalid,
  orderStatusValues,
  paymentStatusValues,
  readOrderListParams,
} from '@/features/admin/utils/adminOrderHelpers'
import { Pagination } from '@/features/catalog/components/Pagination'
import { OrderStatusBadge } from '@/features/orders/components/OrderStatusBadge'
import { orderStatusLabels, paymentStatusLabels } from '@/features/orders/utils/orderStatus'
import { formatDateOnly, formatDateTime } from '@/shared/lib/formatDate'
import { formatVnd } from '@/shared/lib/formatPrice'
import { PrimaryButton } from '@/shared/ui/PrimaryButton'

const SEARCH_DEBOUNCE_MS = 400

const FilterLabel = chakra('label', { base: { color: 'text.muted', display: 'block', fontSize: 'xs', mb: '1' } })

const inputStyle = {
  bg: 'surface.card',
  borderColor: 'border.default',
  _focusVisible: { borderColor: 'primary.main', outlineColor: 'primary.main' },
} as const

export function AdminOrdersPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const params = readOrderListParams(searchParams)
  const ordersQuery = useAdminOrdersQuery(params)

  const [searchDraft, setSearchDraft] = useState(params.search ?? '')
  const urlSearch = params.search ?? ''
  const [syncedUrlSearch, setSyncedUrlSearch] = useState(urlSearch)

  // Ô nhập -> URL (debounce). Bỏ qua nếu URL đã khớp để không ghi đè khi bấm Back.
  useEffect(() => {
    const trimmed = searchDraft.trim()

    const timer = window.setTimeout(() => {
      setSearchParams(
        (current) => {
          if ((current.get('search') ?? '') === trimmed) return current

          const next = new URLSearchParams(current)
          if (trimmed) next.set('search', trimmed)
          else next.delete('search')
          next.delete('page')
          return next
        },
        { replace: true },
      )
    }, SEARCH_DEBOUNCE_MS)

    return () => window.clearTimeout(timer)
  }, [searchDraft, setSearchParams])

  // URL -> ô nhập (khi điều hướng Back/Forward), giữ nguyên nếu chỉ khác khoảng trắng đầu/cuối.
  if (syncedUrlSearch !== urlSearch) {
    setSyncedUrlSearch(urlSearch)
    setSearchDraft((draft) => (draft.trim() === urlSearch ? draft : urlSearch))
  }

  function updateParams(changes: Partial<Record<'deliveryFrom' | 'deliveryTo' | 'page' | 'paymentStatus' | 'status', string>>) {
    const next = new URLSearchParams(searchParams)
    for (const [key, value] of Object.entries(changes)) {
      if (value) next.set(key, value)
      else next.delete(key)
    }
    if (!('page' in changes)) next.delete('page')
    setSearchParams(next)
  }

  function clearFilters() {
    setSearchDraft('')
    setSearchParams({})
  }

  const orders = ordersQuery.data?.orders ?? []
  const rangeInvalid = isDeliveryRangeInvalid(params)

  return (
    <Box as="section">
      <Box mb="6">
        <Heading as="h1" color="text.heading" size="2xl">
          Đơn hàng
        </Heading>
        <Text color="text.muted" mt="1">
          Theo dõi và xử lý đơn hàng của khách.
        </Text>
      </Box>

      <Box display="grid" gap="3" mb="4">
        <Input
          aria-label="Tìm đơn hàng theo mã đơn, tên hoặc số điện thoại"
          onChange={(event) => setSearchDraft(event.target.value)}
          placeholder="Tìm theo mã đơn, tên hoặc số điện thoại"
          type="search"
          value={searchDraft}
          {...inputStyle}
        />
        <Box
          alignItems={{ base: 'stretch', lg: 'end' }}
          display="grid"
          gap="3"
          gridTemplateColumns={{ base: '1fr', sm: 'repeat(2, minmax(0, 1fr))', lg: 'repeat(4, minmax(0, 1fr)) auto' }}
        >
          <Box>
            <FilterLabel htmlFor="order-status-filter">Trạng thái đơn</FilterLabel>
            <AdminSelect
              id="order-status-filter"
              onChange={(event) => updateParams({ status: event.currentTarget.value })}
              value={params.status ?? ''}
            >
              <option value="">Tất cả trạng thái</option>
              {orderStatusValues.map((status) => (
                <option key={status} value={status}>
                  {orderStatusLabels[status]}
                </option>
              ))}
            </AdminSelect>
          </Box>
          <Box>
            <FilterLabel htmlFor="order-payment-filter">Thanh toán</FilterLabel>
            <AdminSelect
              id="order-payment-filter"
              onChange={(event) => updateParams({ paymentStatus: event.currentTarget.value })}
              value={params.paymentStatus ?? ''}
            >
              <option value="">Tất cả thanh toán</option>
              {paymentStatusValues.map((status) => (
                <option key={status} value={status}>
                  {paymentStatusLabels[status]}
                </option>
              ))}
            </AdminSelect>
          </Box>
          <Box>
            <FilterLabel htmlFor="order-delivery-from">Giao từ ngày</FilterLabel>
            <Input
              id="order-delivery-from"
              onChange={(event) => updateParams({ deliveryFrom: event.target.value })}
              type="date"
              value={params.deliveryFrom ?? ''}
              {...inputStyle}
            />
          </Box>
          <Box>
            <FilterLabel htmlFor="order-delivery-to">Giao đến ngày</FilterLabel>
            <Input
              id="order-delivery-to"
              onChange={(event) => updateParams({ deliveryTo: event.target.value })}
              type="date"
              value={params.deliveryTo ?? ''}
              {...inputStyle}
            />
          </Box>
          {hasOrderFilters(params) ? (
            <Button
              borderColor="border.default"
              color="text.body"
              onClick={clearFilters}
              variant="outline"
              _hover={{ bg: 'accent.peach', color: 'accent.onPeach' }}
            >
              Xoá bộ lọc
            </Button>
          ) : null}
        </Box>
        {rangeInvalid ? (
          <Text color="text.heading" fontSize="sm" role="alert">
            Ngày bắt đầu đang sau ngày kết thúc nên chưa có kết quả. Hãy chỉnh lại khoảng ngày giao.
          </Text>
        ) : null}
      </Box>

      <Box
        aria-busy={ordersQuery.isFetching}
        bg="surface.card"
        borderColor="border.default"
        borderRadius="xl"
        borderWidth="1px"
        overflowX="auto"
      >
        {rangeInvalid ? (
          <Text color="text.muted" p="8" textAlign="center">
            Khoảng ngày giao không hợp lệ.
          </Text>
        ) : ordersQuery.isPending ? (
          <Text color="text.muted" p="8" role="status" textAlign="center">
            Đang tải danh sách đơn hàng…
          </Text>
        ) : ordersQuery.isError ? (
          <Box p="8" textAlign="center">
            <Text color="text.body" mb="4">
              {ordersQuery.error.message}
            </Text>
            <PrimaryButton onClick={() => ordersQuery.refetch()}>Thử lại</PrimaryButton>
          </Box>
        ) : orders.length === 0 ? (
          <Text color="text.muted" p="8" role="status" textAlign="center">
            {hasOrderFilters(params) ? 'Không có đơn hàng phù hợp với bộ lọc.' : 'Chưa có đơn hàng nào.'}
          </Text>
        ) : (
          <Table.Root opacity={ordersQuery.isPlaceholderData ? 0.6 : 1} size="md">
            <Table.Caption srOnly>Danh sách đơn hàng</Table.Caption>
            <Table.Header>
              <Table.Row bg="background.secondary">
                <Table.ColumnHeader color="text.heading">Mã đơn</Table.ColumnHeader>
                <Table.ColumnHeader color="text.heading">Khách hàng</Table.ColumnHeader>
                <Table.ColumnHeader color="text.heading">Ngày giao</Table.ColumnHeader>
                <Table.ColumnHeader color="text.heading" textAlign="end">
                  SL
                </Table.ColumnHeader>
                <Table.ColumnHeader color="text.heading" textAlign="end">
                  Tổng tiền
                </Table.ColumnHeader>
                <Table.ColumnHeader color="text.heading">Thanh toán</Table.ColumnHeader>
                <Table.ColumnHeader color="text.heading">Trạng thái</Table.ColumnHeader>
              </Table.Row>
            </Table.Header>
            <Table.Body>
              {orders.map((order) => (
                <Table.Row bg="transparent" key={order.id}>
                  <Table.Cell>
                    <Link
                      className="font-semibold text-text-heading no-underline hover:text-primary-main focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-main"
                      to={`/admin/orders/${order.id}`}
                    >
                      {order.orderNumber}
                    </Link>
                    <Text color="text.muted" fontSize="xs">
                      {formatDateTime(order.createdAt)}
                    </Text>
                  </Table.Cell>
                  <Table.Cell>
                    <Text color="text.heading">{order.recipientName}</Text>
                    <Text color="text.muted" fontSize="xs">
                      {order.recipientPhone} · {order.customerEmail}
                    </Text>
                  </Table.Cell>
                  <Table.Cell color="text.body">{formatDateOnly(order.deliveryDate)}</Table.Cell>
                  <Table.Cell color="text.body" textAlign="end">
                    {order.itemCount}
                  </Table.Cell>
                  <Table.Cell color="text.body" textAlign="end">
                    {formatVnd(order.totalAmount)}
                  </Table.Cell>
                  <Table.Cell color={order.needsRefund ? 'primary.main' : 'text.body'} fontWeight={order.needsRefund ? 'semibold' : undefined}>
                    {order.needsRefund ? 'Cần hoàn tiền' : paymentStatusLabels[order.paymentStatus]}
                  </Table.Cell>
                  <Table.Cell>
                    <OrderStatusBadge status={order.status} />
                  </Table.Cell>
                </Table.Row>
              ))}
            </Table.Body>
          </Table.Root>
        )}
      </Box>

      {ordersQuery.data && !rangeInvalid ? (
        <Box mt="6">
          <Pagination
            meta={ordersQuery.data.meta}
            onPageChange={(page) => {
              updateParams({ page: String(page) })
              window.scrollTo({ top: 0 })
            }}
          />
        </Box>
      ) : null}
    </Box>
  )
}
