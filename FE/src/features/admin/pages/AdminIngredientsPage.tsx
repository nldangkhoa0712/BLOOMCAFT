import { Badge, Box, Button, Heading, HStack, Input, Table, Text } from '@chakra-ui/react'
import { Plus } from 'lucide-react'
import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'

import { AdminSelect } from '@/features/admin/components/AdminSelect'
import { IngredientFormDialog } from '@/features/admin/components/IngredientFormDialog'
import {
  StockActionDialog,
  type StockActionMode,
  type StockActionValues,
} from '@/features/admin/components/StockActionDialog'
import {
  useAdjustIngredientMutation,
  useCreateIngredientMutation,
  useIngredientListQuery,
  useReceiveIngredientMutation,
  useUpdateIngredientMutation,
} from '@/features/admin/hooks/useAdminInventory'
import { useUrlSearchField } from '@/features/admin/hooks/useUrlSearchField'
import {
  type IngredientFormValues,
  toCreatePayload,
  toUpdatePayload,
} from '@/features/admin/schemas/ingredientSchemas'
import type { Ingredient } from '@/features/admin/types/adminInventory'
import {
  formatQuantity,
  ingredientTypeLabels,
  ingredientTypeValues,
  readIngredientParams,
} from '@/features/admin/utils/adminInventoryHelpers'
import { Pagination } from '@/features/catalog/components/Pagination'
import { formatVnd } from '@/shared/lib/formatPrice'
import { PrimaryButton } from '@/shared/ui/PrimaryButton'

type DialogState =
  | { ingredient: Ingredient; kind: 'stock'; mode: StockActionMode }
  | { ingredient?: Ingredient | undefined; kind: 'form' }

export function AdminIngredientsPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const params = readIngredientParams(searchParams)
  const listQuery = useIngredientListQuery(params)
  const createIngredient = useCreateIngredientMutation()
  const updateIngredient = useUpdateIngredientMutation()
  const receive = useReceiveIngredientMutation()
  const adjust = useAdjustIngredientMutation()

  const [searchDraft, setSearchDraft] = useUrlSearchField(searchParams, setSearchParams)
  const [dialog, setDialog] = useState<DialogState | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  function updateParams(changes: Partial<Record<'page' | 'type', string>>) {
    const next = new URLSearchParams(searchParams)
    for (const [key, value] of Object.entries(changes)) {
      if (value) next.set(key, value)
      else next.delete(key)
    }
    if (!('page' in changes)) next.delete('page')
    setSearchParams(next)
  }

  async function handleFormSubmit(values: IngredientFormValues) {
    if (dialog?.kind !== 'form') return

    if (dialog.ingredient) {
      await updateIngredient.mutateAsync({
        ingredientId: dialog.ingredient.id,
        payload: toUpdatePayload(values),
      })
      setNotice(`Đã cập nhật nguyên liệu "${values.name.trim()}".`)
    } else {
      await createIngredient.mutateAsync(toCreatePayload(values))
      setNotice(`Đã tạo nguyên liệu "${values.name.trim()}". Hãy nhập kho để bắt đầu sử dụng.`)
    }
    setDialog(null)
  }

  async function handleStockSubmit({ note, quantity }: StockActionValues) {
    if (dialog?.kind !== 'stock') return
    const { ingredient, mode } = dialog

    if (mode === 'receive') {
      await receive.mutateAsync({
        ingredientId: ingredient.id,
        payload: { note: note || undefined, quantity },
      })
      setNotice(`Đã nhập ${formatQuantity(quantity)} ${ingredient.unit} cho "${ingredient.name}".`)
    } else {
      await adjust.mutateAsync({ ingredientId: ingredient.id, payload: { newOnHandQty: quantity, note } })
      setNotice(`Đã điều chỉnh tồn của "${ingredient.name}" về ${formatQuantity(quantity)} ${ingredient.unit}.`)
    }
    setDialog(null)
  }

  const items = listQuery.data?.items ?? []
  const filtered = Boolean(params.search || params.type)

  return (
    <Box as="section">
      <HStack flexWrap="wrap" gap="3" justify="space-between" mb="6">
        <Box>
          <Heading as="h1" color="text.heading" size="2xl">
            Nguyên liệu
          </Heading>
          <Text color="text.muted" mt="1">
            Hoa, giấy gói và phụ kiện dùng để làm bó hoa, kèm tồn kho nguyên liệu.
          </Text>
        </Box>
        <PrimaryButton
          onClick={() => {
            setNotice(null)
            setDialog({ kind: 'form' })
          }}
        >
          <Plus aria-hidden size={18} />
          Thêm nguyên liệu
        </PrimaryButton>
      </HStack>

      <Box
        alignItems={{ base: 'stretch', md: 'center' }}
        display="flex"
        flexDirection={{ base: 'column', md: 'row' }}
        gap="3"
        mb="4"
      >
        <Input
          aria-label="Tìm nguyên liệu theo tên hoặc mã"
          bg="surface.card"
          borderColor="border.default"
          flex="1"
          onChange={(event) => setSearchDraft(event.target.value)}
          placeholder="Tìm theo tên hoặc mã"
          type="search"
          value={searchDraft}
          _focusVisible={{ borderColor: 'primary.main', outlineColor: 'primary.main' }}
        />
        <Box w={{ base: 'full', md: '14rem' }}>
          <AdminSelect
            aria-label="Lọc theo loại nguyên liệu"
            onChange={(event) => updateParams({ type: event.currentTarget.value })}
            value={params.type ?? ''}
          >
            <option value="">Tất cả loại</option>
            {ingredientTypeValues.map((type) => (
              <option key={type} value={type}>
                {ingredientTypeLabels[type]}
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
        aria-busy={listQuery.isFetching}
        bg="surface.card"
        borderColor="border.default"
        borderRadius="xl"
        borderWidth="1px"
        overflowX="auto"
      >
        {listQuery.isPending ? (
          <Text color="text.muted" p="8" role="status" textAlign="center">
            Đang tải nguyên liệu…
          </Text>
        ) : listQuery.isError ? (
          <Box p="8" textAlign="center">
            <Text color="text.body" mb="4">
              {listQuery.error.message}
            </Text>
            <PrimaryButton onClick={() => listQuery.refetch()}>Thử lại</PrimaryButton>
          </Box>
        ) : items.length === 0 ? (
          <Text color="text.muted" p="8" role="status" textAlign="center">
            {filtered ? 'Không có nguyên liệu phù hợp.' : 'Chưa có nguyên liệu nào. Hãy thêm nguyên liệu đầu tiên.'}
          </Text>
        ) : (
          <Table.Root opacity={listQuery.isPlaceholderData ? 0.6 : 1} size="md">
            <Table.Caption srOnly>Danh sách nguyên liệu</Table.Caption>
            <Table.Header>
              <Table.Row bg="background.secondary">
                <Table.ColumnHeader color="text.heading">Nguyên liệu</Table.ColumnHeader>
                <Table.ColumnHeader color="text.heading">Loại</Table.ColumnHeader>
                <Table.ColumnHeader color="text.heading" textAlign="end">
                  Đơn giá
                </Table.ColumnHeader>
                <Table.ColumnHeader color="text.heading" textAlign="end">
                  Tồn thực tế
                </Table.ColumnHeader>
                <Table.ColumnHeader color="text.heading" textAlign="end">
                  Khả dụng
                </Table.ColumnHeader>
                <Table.ColumnHeader color="text.heading">Trạng thái</Table.ColumnHeader>
                <Table.ColumnHeader color="text.heading" textAlign="end">
                  Thao tác
                </Table.ColumnHeader>
              </Table.Row>
            </Table.Header>
            <Table.Body>
              {items.map((ingredient) => (
                <Table.Row bg="transparent" key={ingredient.id}>
                  <Table.Cell>
                    <Text color="text.heading" fontWeight="semibold">
                      {ingredient.name}
                    </Text>
                    <Text color="text.muted" fontSize="xs">
                      {ingredient.code}
                      {ingredient.color ? ` · ${ingredient.color}` : ''}
                    </Text>
                  </Table.Cell>
                  <Table.Cell color="text.body">{ingredientTypeLabels[ingredient.ingredientType]}</Table.Cell>
                  <Table.Cell color="text.body" textAlign="end">
                    {formatVnd(ingredient.unitCost)} / {ingredient.unit}
                  </Table.Cell>
                  <Table.Cell color="text.body" textAlign="end">
                    {formatQuantity(ingredient.onHandQty)} {ingredient.unit}
                  </Table.Cell>
                  <Table.Cell color="text.heading" fontWeight="semibold" textAlign="end">
                    {formatQuantity(ingredient.availableQty)} {ingredient.unit}
                  </Table.Cell>
                  <Table.Cell>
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
                  </Table.Cell>
                  <Table.Cell>
                    <HStack flexWrap="wrap" gap="2" justify="flex-end">
                      <PrimaryButton
                        aria-label={`Nhập kho ${ingredient.name}`}
                        onClick={() => {
                          setNotice(null)
                          setDialog({ ingredient, kind: 'stock', mode: 'receive' })
                        }}
                        size="sm"
                      >
                        Nhập kho
                      </PrimaryButton>
                      <Button
                        aria-label={`Kiểm kê ${ingredient.name}`}
                        borderColor="border.default"
                        color="text.body"
                        onClick={() => {
                          setNotice(null)
                          setDialog({ ingredient, kind: 'stock', mode: 'adjust' })
                        }}
                        size="sm"
                        variant="outline"
                      >
                        Kiểm kê
                      </Button>
                      <Button
                        aria-label={`Sửa nguyên liệu ${ingredient.name}`}
                        borderColor="border.default"
                        color="text.body"
                        onClick={() => {
                          setNotice(null)
                          setDialog({ ingredient, kind: 'form' })
                        }}
                        size="sm"
                        variant="outline"
                      >
                        Sửa
                      </Button>
                      <Button
                        aria-label={`Xem lịch sử tồn kho ${ingredient.name}`}
                        asChild
                        borderColor="border.default"
                        color="text.body"
                        size="sm"
                        variant="outline"
                      >
                        <Link to={`/admin/ingredients/${ingredient.id}`}>Lịch sử</Link>
                      </Button>
                    </HStack>
                  </Table.Cell>
                </Table.Row>
              ))}
            </Table.Body>
          </Table.Root>
        )}
      </Box>

      {listQuery.data ? (
        <Box mt="6">
          <Pagination
            meta={listQuery.data.meta}
            onPageChange={(page) => {
              updateParams({ page: String(page) })
              window.scrollTo({ top: 0 })
            }}
          />
        </Box>
      ) : null}

      {dialog?.kind === 'form' ? (
        <IngredientFormDialog
          ingredient={dialog.ingredient}
          onClose={() => setDialog(null)}
          onSubmit={handleFormSubmit}
          open
        />
      ) : null}

      {dialog?.kind === 'stock' ? (
        <StockActionDialog
          decimal
          mode={dialog.mode}
          onClose={() => setDialog(null)}
          onHandQty={dialog.ingredient.onHandQty}
          onSubmit={handleStockSubmit}
          open
          reservedQty={dialog.ingredient.reservedQty}
          subject={dialog.ingredient.name}
          unitLabel={dialog.ingredient.unit}
        />
      ) : null}
    </Box>
  )
}
