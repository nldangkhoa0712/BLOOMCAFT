import { Badge, Box, Button, Heading, HStack, Input, Table, Text } from '@chakra-ui/react'
import { ImageOff } from 'lucide-react'
import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'

import { AdminSelect } from '@/features/admin/components/AdminSelect'
import {
  StockActionDialog,
  type StockActionMode,
  type StockActionValues,
} from '@/features/admin/components/StockActionDialog'
import { useUrlSearchField } from '@/features/admin/hooks/useUrlSearchField'
import {
  useAdjustStockMutation,
  useReceiveStockMutation,
  useStockListQuery,
} from '@/features/admin/hooks/useAdminInventory'
import type { StockItem } from '@/features/admin/types/adminInventory'
import {
  formatQuantity,
  readStockParams,
  stockFilterLabels,
  stockFilterValues,
} from '@/features/admin/utils/adminInventoryHelpers'
import { Pagination } from '@/features/catalog/components/Pagination'
import { PrimaryButton } from '@/shared/ui/PrimaryButton'

interface DialogState {
  item: StockItem
  mode: StockActionMode
}

export function AdminStockPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const params = readStockParams(searchParams)
  const stockQuery = useStockListQuery(params)
  const receive = useReceiveStockMutation()
  const adjust = useAdjustStockMutation()

  const [searchDraft, setSearchDraft] = useUrlSearchField(searchParams, setSearchParams)
  const [dialog, setDialog] = useState<DialogState | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  function updateParams(changes: Partial<Record<'page' | 'stock', string>>) {
    const next = new URLSearchParams(searchParams)
    for (const [key, value] of Object.entries(changes)) {
      if (value) next.set(key, value)
      else next.delete(key)
    }
    if (!('page' in changes)) next.delete('page')
    setSearchParams(next)
  }

  async function handleSubmit({ note, quantity }: StockActionValues) {
    if (!dialog) return
    const { item, mode } = dialog

    if (mode === 'receive') {
      await receive.mutateAsync({ payload: { note: note || undefined, quantity }, productId: item.productId })
      setNotice(`Đã nhập ${formatQuantity(quantity)} sản phẩm cho "${item.name}".`)
    } else {
      await adjust.mutateAsync({ payload: { newOnHandQty: quantity, note }, productId: item.productId })
      setNotice(`Đã điều chỉnh tồn của "${item.name}" về ${formatQuantity(quantity)}.`)
    }
    setDialog(null)
  }

  const items = stockQuery.data?.items ?? []
  const filtered = Boolean(params.search || params.stock)

  return (
    <Box as="section">
      <Box mb="6">
        <Heading as="h1" color="text.heading" size="2xl">
          Tồn kho
        </Heading>
        <Text color="text.muted" mt="1">
          Số lượng bó hoa thành phẩm có thể bán. Sản phẩm chưa nhập kho sẽ hiển thị &quot;Hết hàng&quot; ở cửa hàng.
        </Text>
      </Box>

      <Box
        alignItems={{ base: 'stretch', md: 'center' }}
        display="flex"
        flexDirection={{ base: 'column', md: 'row' }}
        gap="3"
        mb="4"
      >
        <Input
          aria-label="Tìm sản phẩm theo tên hoặc SKU"
          bg="surface.card"
          borderColor="border.default"
          flex="1"
          onChange={(event) => setSearchDraft(event.target.value)}
          placeholder="Tìm theo tên hoặc SKU"
          type="search"
          value={searchDraft}
          _focusVisible={{ borderColor: 'primary.main', outlineColor: 'primary.main' }}
        />
        <Box w={{ base: 'full', md: '14rem' }}>
          <AdminSelect
            aria-label="Lọc theo tình trạng tồn kho"
            onChange={(event) => updateParams({ stock: event.currentTarget.value })}
            value={params.stock ?? ''}
          >
            <option value="">Tất cả tình trạng</option>
            {stockFilterValues.map((value) => (
              <option key={value} value={value}>
                {stockFilterLabels[value]}
              </option>
            ))}
          </AdminSelect>
        </Box>
      </Box>

      <Box aria-live="polite" role="status">
        {notice ? (
          <Text bg="accent.sage" borderRadius="lg" color="accent.onSage" fontSize="sm" mb="4" p="3">
            {notice}
          </Text>
        ) : null}
      </Box>

      <Box
        aria-busy={stockQuery.isFetching}
        bg="surface.card"
        borderColor="border.default"
        borderRadius="xl"
        borderWidth="1px"
        overflowX="auto"
      >
        {stockQuery.isPending ? (
          <Text color="text.muted" p="8" role="status" textAlign="center">
            Đang tải tồn kho…
          </Text>
        ) : stockQuery.isError ? (
          <Box p="8" textAlign="center">
            <Text color="text.body" mb="4">
              {stockQuery.error.message}
            </Text>
            <PrimaryButton onClick={() => stockQuery.refetch()}>Thử lại</PrimaryButton>
          </Box>
        ) : items.length === 0 ? (
          <Text color="text.muted" p="8" role="status" textAlign="center">
            {filtered ? 'Không có sản phẩm phù hợp.' : 'Chưa có sản phẩm nào.'}
          </Text>
        ) : (
          <Table.Root opacity={stockQuery.isPlaceholderData ? 0.6 : 1} size="md">
            <Table.Caption srOnly>Tồn kho thành phẩm theo sản phẩm</Table.Caption>
            <Table.Header>
              <Table.Row bg="background.secondary">
                <Table.ColumnHeader color="text.heading" w="16">
                  <span className="sr-only">Ảnh</span>
                </Table.ColumnHeader>
                <Table.ColumnHeader color="text.heading">Sản phẩm</Table.ColumnHeader>
                <Table.ColumnHeader color="text.heading" textAlign="end">
                  Tồn thực tế
                </Table.ColumnHeader>
                <Table.ColumnHeader color="text.heading" textAlign="end">
                  Giữ chỗ
                </Table.ColumnHeader>
                <Table.ColumnHeader color="text.heading" textAlign="end">
                  Khả dụng
                </Table.ColumnHeader>
                <Table.ColumnHeader color="text.heading">Tình trạng</Table.ColumnHeader>
                <Table.ColumnHeader color="text.heading" textAlign="end">
                  Thao tác
                </Table.ColumnHeader>
              </Table.Row>
            </Table.Header>
            <Table.Body>
              {items.map((item) => (
                <Table.Row bg="transparent" key={item.productId}>
                  <Table.Cell>
                    {item.image ? (
                      <img
                        alt={item.image.altText ?? item.name}
                        className="h-12 w-12 rounded-md object-cover"
                        height={48}
                        loading="lazy"
                        src={item.image.secureUrl}
                        width={48}
                      />
                    ) : (
                      <Box
                        alignItems="center"
                        aria-label="Chưa có ảnh"
                        bg="background.secondary"
                        borderRadius="md"
                        color="text.muted"
                        display="flex"
                        h="12"
                        justifyContent="center"
                        role="img"
                        w="12"
                      >
                        <ImageOff aria-hidden size={18} />
                      </Box>
                    )}
                  </Table.Cell>
                  <Table.Cell>
                    <Text color="text.heading" fontWeight="semibold">
                      {item.name}
                    </Text>
                    <Text color="text.muted" fontSize="xs">
                      {item.sku}
                    </Text>
                  </Table.Cell>
                  <Table.Cell color="text.body" textAlign="end">
                    {formatQuantity(item.onHandQty)}
                  </Table.Cell>
                  <Table.Cell color="text.body" textAlign="end">
                    {formatQuantity(item.reservedQty)}
                  </Table.Cell>
                  <Table.Cell color="text.heading" fontWeight="semibold" textAlign="end">
                    {formatQuantity(item.availableQty)}
                  </Table.Cell>
                  <Table.Cell>
                    <Badge
                      {...(item.availableQty > 0
                        ? { bg: 'accent.sage', borderColor: 'accent.sage', color: 'accent.onSage' }
                        : { bg: 'accent.peach', borderColor: 'accent.peach', color: 'accent.onPeach' })}
                      borderRadius="full"
                      borderWidth="1px"
                      px="2.5"
                      py="0.5"
                    >
                      {item.availableQty > 0 ? 'Còn hàng' : 'Hết hàng'}
                    </Badge>
                  </Table.Cell>
                  <Table.Cell>
                    <HStack flexWrap="wrap" gap="2" justify="flex-end">
                      <PrimaryButton
                        aria-label={`Nhập kho ${item.name}`}
                        onClick={() => {
                          setNotice(null)
                          setDialog({ item, mode: 'receive' })
                        }}
                        size="sm"
                      >
                        Nhập kho
                      </PrimaryButton>
                      <Button
                        aria-label={`Kiểm kê ${item.name}`}
                        borderColor="border.default"
                        color="text.body"
                        onClick={() => {
                          setNotice(null)
                          setDialog({ item, mode: 'adjust' })
                        }}
                        size="sm"
                        variant="outline"
                      >
                        Kiểm kê
                      </Button>
                      <Button
                        aria-label={`Xem lịch sử tồn kho ${item.name}`}
                        asChild
                        borderColor="border.default"
                        color="text.body"
                        size="sm"
                        variant="outline"
                      >
                        <Link to={`/admin/inventory/${item.productId}`}>Lịch sử</Link>
                      </Button>
                    </HStack>
                  </Table.Cell>
                </Table.Row>
              ))}
            </Table.Body>
          </Table.Root>
        )}
      </Box>

      {stockQuery.data ? (
        <Box mt="6">
          <Pagination
            meta={stockQuery.data.meta}
            onPageChange={(page) => {
              updateParams({ page: String(page) })
              window.scrollTo({ top: 0 })
            }}
          />
        </Box>
      ) : null}

      {dialog ? (
        <StockActionDialog
          decimal={false}
          mode={dialog.mode}
          onClose={() => setDialog(null)}
          onHandQty={dialog.item.onHandQty}
          onSubmit={handleSubmit}
          open
          reservedQty={dialog.item.reservedQty}
          subject={dialog.item.name}
          unitLabel="sản phẩm"
        />
      ) : null}
    </Box>
  )
}
