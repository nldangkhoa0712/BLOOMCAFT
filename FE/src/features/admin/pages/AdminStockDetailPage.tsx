import { Box, Button, Heading, HStack, Text } from '@chakra-ui/react'
import { useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'

import { StockActionDialog, type StockActionMode, type StockActionValues } from '@/features/admin/components/StockActionDialog'
import { StockLedgerTable } from '@/features/admin/components/StockLedgerTable'
import { StockStatCards } from '@/features/admin/components/StockStatCards'
import {
  useAdjustStockMutation,
  useReceiveStockMutation,
  useStockLedgerQuery,
  useStockQuery,
} from '@/features/admin/hooks/useAdminInventory'
import { formatQuantity } from '@/features/admin/utils/adminInventoryHelpers'
import { Pagination } from '@/features/catalog/components/Pagination'
import { normalizeApiError } from '@/shared/api/errors'
import { PrimaryButton } from '@/shared/ui/PrimaryButton'

function parsePage(value: string | null): number {
  const page = Number(value)
  return Number.isInteger(page) && page >= 1 ? page : 1
}

export function AdminStockDetailPage() {
  const { productId = '' } = useParams()
  const [searchParams, setSearchParams] = useSearchParams()
  const page = parsePage(searchParams.get('page'))
  const stockQuery = useStockQuery(productId)
  const ledgerQuery = useStockLedgerQuery(productId, page)
  const receive = useReceiveStockMutation()
  const adjust = useAdjustStockMutation()

  const [mode, setMode] = useState<StockActionMode | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  if (stockQuery.isPending) {
    return (
      <Text color="text.muted" py="16" role="status" textAlign="center">
        Đang tải tồn kho…
      </Text>
    )
  }

  if (stockQuery.isError) {
    const notFound = normalizeApiError(stockQuery.error).code === 'PRODUCT_NOT_FOUND'

    return (
      <Box py="16" role="alert" textAlign="center">
        <Heading as="h1" color="text.heading" size="2xl">
          {notFound ? 'Không tìm thấy sản phẩm' : 'Không tải được tồn kho'}
        </Heading>
        <Text color="text.muted" mt="2">
          {stockQuery.error.message}
        </Text>
        {notFound ? (
          <PrimaryButton asChild mt="6">
            <Link to="/admin/inventory">Về danh sách tồn kho</Link>
          </PrimaryButton>
        ) : (
          <PrimaryButton mt="6" onClick={() => stockQuery.refetch()}>
            Thử lại
          </PrimaryButton>
        )}
      </Box>
    )
  }

  const item = stockQuery.data
  if (!item) return null

  async function handleSubmit({ note, quantity }: StockActionValues) {
    if (!item) return

    if (mode === 'receive') {
      await receive.mutateAsync({ payload: { note: note || undefined, quantity }, productId })
      setNotice(`Đã nhập ${formatQuantity(quantity)} sản phẩm.`)
    } else {
      await adjust.mutateAsync({ payload: { newOnHandQty: quantity, note }, productId })
      setNotice(`Đã điều chỉnh tồn về ${formatQuantity(quantity)}.`)
    }
    setMode(null)
  }

  return (
    <Box as="section">
      <Link
        className="mb-4 inline-block text-sm text-text-muted no-underline hover:text-primary-main focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-main"
        to="/admin/inventory"
      >
        ← Danh sách tồn kho
      </Link>

      <HStack flexWrap="wrap" gap="3" justify="space-between" mb="6">
        <Box>
          <Heading as="h1" color="text.heading" size="2xl">
            {item.name}
          </Heading>
          <Text color="text.muted" fontSize="sm" mt="1">
            SKU {item.sku}
          </Text>
        </Box>
        <HStack gap="2">
          <PrimaryButton
            onClick={() => {
              setNotice(null)
              setMode('receive')
            }}
          >
            Nhập kho
          </PrimaryButton>
          <Button
            borderColor="border.default"
            color="text.body"
            onClick={() => {
              setNotice(null)
              setMode('adjust')
            }}
            variant="outline"
          >
            Kiểm kê
          </Button>
        </HStack>
      </HStack>

      <Box aria-live="polite" role="status">
        {notice ? (
          <Text bg="accent.sage" borderRadius="lg" color="accent.onSage" fontSize="sm" mb="4" p="3">
            {notice}
          </Text>
        ) : null}
      </Box>

      <StockStatCards
        available={formatQuantity(item.availableQty)}
        onHand={formatQuantity(item.onHandQty)}
        reserved={formatQuantity(item.reservedQty)}
        unit="sản phẩm"
      />

      <Heading as="h2" color="text.heading" mb="3" mt="8" size="lg">
        Sổ giao dịch
      </Heading>
      <Box
        aria-busy={ledgerQuery.isFetching}
        bg="surface.card"
        borderColor="border.default"
        borderRadius="xl"
        borderWidth="1px"
        opacity={ledgerQuery.isPlaceholderData ? 0.6 : 1}
      >
        {ledgerQuery.isPending ? (
          <Text color="text.muted" p="8" role="status" textAlign="center">
            Đang tải sổ giao dịch…
          </Text>
        ) : ledgerQuery.isError ? (
          <Box p="8" textAlign="center">
            <Text color="text.body" mb="4">
              {ledgerQuery.error.message}
            </Text>
            <PrimaryButton onClick={() => ledgerQuery.refetch()}>Thử lại</PrimaryButton>
          </Box>
        ) : (
          <StockLedgerTable caption={`Sổ giao dịch tồn kho của ${item.name}`} rows={ledgerQuery.data?.entries ?? []} />
        )}
      </Box>

      {ledgerQuery.data ? (
        <Box mt="6">
          <Pagination
            meta={ledgerQuery.data.meta}
            onPageChange={(nextPage) => {
              setSearchParams(nextPage === 1 ? {} : { page: String(nextPage) })
            }}
          />
        </Box>
      ) : null}

      {mode ? (
        <StockActionDialog
          decimal={false}
          mode={mode}
          onClose={() => setMode(null)}
          onHandQty={item.onHandQty}
          onSubmit={handleSubmit}
          open
          reservedQty={item.reservedQty}
          subject={item.name}
          unitLabel="sản phẩm"
        />
      ) : null}
    </Box>
  )
}
