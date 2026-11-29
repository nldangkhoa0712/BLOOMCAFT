import { Badge, Box, Button, Heading, HStack, Text } from '@chakra-ui/react'
import { useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'

import { IngredientFormDialog } from '@/features/admin/components/IngredientFormDialog'
import { StockActionDialog, type StockActionMode, type StockActionValues } from '@/features/admin/components/StockActionDialog'
import { StockLedgerTable } from '@/features/admin/components/StockLedgerTable'
import { StockStatCards } from '@/features/admin/components/StockStatCards'
import {
  useAdjustIngredientMutation,
  useIngredientLedgerQuery,
  useIngredientQuery,
  useReceiveIngredientMutation,
  useUpdateIngredientMutation,
} from '@/features/admin/hooks/useAdminInventory'
import { type IngredientFormValues, toUpdatePayload } from '@/features/admin/schemas/ingredientSchemas'
import { formatQuantity, ingredientTypeLabels } from '@/features/admin/utils/adminInventoryHelpers'
import { Pagination } from '@/features/catalog/components/Pagination'
import { normalizeApiError } from '@/shared/api/errors'
import { formatVnd } from '@/shared/lib/formatPrice'
import { PrimaryButton } from '@/shared/ui/PrimaryButton'

type DialogState = { kind: 'form' } | { kind: 'stock'; mode: StockActionMode }

function parsePage(value: string | null): number {
  const page = Number(value)
  return Number.isInteger(page) && page >= 1 ? page : 1
}

export function AdminIngredientDetailPage() {
  const { ingredientId = '' } = useParams()
  const [searchParams, setSearchParams] = useSearchParams()
  const page = parsePage(searchParams.get('page'))
  const ingredientQuery = useIngredientQuery(ingredientId)
  const ledgerQuery = useIngredientLedgerQuery(ingredientId, page)
  const receive = useReceiveIngredientMutation()
  const adjust = useAdjustIngredientMutation()
  const update = useUpdateIngredientMutation()

  const [dialog, setDialog] = useState<DialogState | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  if (ingredientQuery.isPending) {
    return (
      <Text color="text.muted" py="16" role="status" textAlign="center">
        Đang tải nguyên liệu…
      </Text>
    )
  }

  if (ingredientQuery.isError) {
    const notFound = normalizeApiError(ingredientQuery.error).code === 'INGREDIENT_NOT_FOUND'

    return (
      <Box py="16" role="alert" textAlign="center">
        <Heading as="h1" color="text.heading" size="2xl">
          {notFound ? 'Không tìm thấy nguyên liệu' : 'Không tải được nguyên liệu'}
        </Heading>
        <Text color="text.muted" mt="2">
          {ingredientQuery.error.message}
        </Text>
        {notFound ? (
          <PrimaryButton asChild mt="6">
            <Link to="/admin/ingredients">Về danh sách nguyên liệu</Link>
          </PrimaryButton>
        ) : (
          <PrimaryButton mt="6" onClick={() => ingredientQuery.refetch()}>
            Thử lại
          </PrimaryButton>
        )}
      </Box>
    )
  }

  const ingredient = ingredientQuery.data
  if (!ingredient) return null

  async function handleStockSubmit({ note, quantity }: StockActionValues) {
    if (dialog?.kind !== 'stock' || !ingredient) return

    if (dialog.mode === 'receive') {
      await receive.mutateAsync({ ingredientId, payload: { note: note || undefined, quantity } })
      setNotice(`Đã nhập ${formatQuantity(quantity)} ${ingredient.unit}.`)
    } else {
      await adjust.mutateAsync({ ingredientId, payload: { newOnHandQty: quantity, note } })
      setNotice(`Đã điều chỉnh tồn về ${formatQuantity(quantity)} ${ingredient.unit}.`)
    }
    setDialog(null)
  }

  async function handleFormSubmit(values: IngredientFormValues) {
    await update.mutateAsync({ ingredientId, payload: toUpdatePayload(values) })
    setNotice('Đã cập nhật thông tin nguyên liệu.')
    setDialog(null)
  }

  return (
    <Box as="section">
      <Link
        className="mb-4 inline-block text-sm text-text-muted no-underline hover:text-primary-main focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-main"
        to="/admin/ingredients"
      >
        ← Danh sách nguyên liệu
      </Link>

      <HStack flexWrap="wrap" gap="3" justify="space-between" mb="6">
        <Box>
          <HStack flexWrap="wrap" gap="3">
            <Heading as="h1" color="text.heading" size="2xl">
              {ingredient.name}
            </Heading>
            <Badge
              {...(ingredient.isActive
                ? { bg: 'accent.sage', borderColor: 'accent.sage', color: 'accent.onSage' }
                : { bg: 'background.secondary', borderColor: 'border.default', color: 'text.muted' })}
              borderRadius="full"
              borderWidth="1px"
              px="2.5"
              py="0.5"
            >
              {ingredient.isActive ? 'Đang dùng' : 'Ngừng dùng'}
            </Badge>
          </HStack>
          <Text color="text.muted" fontSize="sm" mt="1">
            {ingredient.code} · {ingredientTypeLabels[ingredient.ingredientType]}
            {ingredient.color ? ` · ${ingredient.color}` : ''} · {formatVnd(ingredient.unitCost)} / {ingredient.unit}
          </Text>
        </Box>
        <HStack flexWrap="wrap" gap="2">
          <PrimaryButton
            onClick={() => {
              setNotice(null)
              setDialog({ kind: 'stock', mode: 'receive' })
            }}
          >
            Nhập kho
          </PrimaryButton>
          <Button
            borderColor="border.default"
            color="text.body"
            onClick={() => {
              setNotice(null)
              setDialog({ kind: 'stock', mode: 'adjust' })
            }}
            variant="outline"
          >
            Kiểm kê
          </Button>
          <Button
            borderColor="border.default"
            color="text.body"
            onClick={() => {
              setNotice(null)
              setDialog({ kind: 'form' })
            }}
            variant="outline"
          >
            Sửa thông tin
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
        available={formatQuantity(ingredient.availableQty)}
        onHand={formatQuantity(ingredient.onHandQty)}
        reserved={formatQuantity(ingredient.reservedQty)}
        unit={ingredient.unit}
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
          <StockLedgerTable
            caption={`Sổ giao dịch tồn kho của ${ingredient.name}`}
            rows={ledgerQuery.data?.entries ?? []}
            showUnitCost
          />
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

      {dialog?.kind === 'stock' ? (
        <StockActionDialog
          decimal
          mode={dialog.mode}
          onClose={() => setDialog(null)}
          onHandQty={ingredient.onHandQty}
          onSubmit={handleStockSubmit}
          open
          reservedQty={ingredient.reservedQty}
          subject={ingredient.name}
          unitLabel={ingredient.unit}
        />
      ) : null}

      {dialog?.kind === 'form' ? (
        <IngredientFormDialog ingredient={ingredient} onClose={() => setDialog(null)} onSubmit={handleFormSubmit} open />
      ) : null}
    </Box>
  )
}
