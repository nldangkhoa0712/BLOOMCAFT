import { Box, Button, Heading, HStack, Input, Table, Text } from '@chakra-ui/react'
import { ImageOff, Pencil, Plus } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'

import { AdminSelect } from '@/features/admin/components/AdminSelect'
import { ConfirmDialog } from '@/features/admin/components/ConfirmDialog'
import { StatusBadge } from '@/features/admin/components/StatusBadge'
import { useAdminProductsQuery, useUpdateProductMutation } from '@/features/admin/hooks/useAdminCatalog'
import { productStatusValues } from '@/features/admin/schemas/adminSchemas'
import type { AdminProductListParams, AdminProductSummary, ProductStatus } from '@/features/admin/types/admin'
import { productStatusLabels } from '@/features/admin/utils/adminHelpers'
import { Pagination } from '@/features/catalog/components/Pagination'
import { normalizeApiError } from '@/shared/api/errors'
import { formatVnd } from '@/shared/lib/formatPrice'
import { PrimaryButton } from '@/shared/ui/PrimaryButton'

const PAGE_SIZE = 20
const SEARCH_DEBOUNCE_MS = 400

function readParams(searchParams: URLSearchParams): AdminProductListParams {
  const page = Number(searchParams.get('page'))
  const status = searchParams.get('status') as ProductStatus | null

  return {
    limit: PAGE_SIZE,
    page: Number.isInteger(page) && page > 0 ? page : 1,
    search: searchParams.get('search') || undefined,
    status: status && productStatusValues.includes(status) ? status : undefined,
  }
}

export function AdminProductsPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const params = readParams(searchParams)
  const productsQuery = useAdminProductsQuery(params)
  const updateProduct = useUpdateProductMutation()

  const [searchDraft, setSearchDraft] = useState(params.search ?? '')
  const [target, setTarget] = useState<AdminProductSummary | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)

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

  function updateParams(changes: Partial<Record<'page' | 'status', string>>) {
    const next = new URLSearchParams(searchParams)
    for (const [key, value] of Object.entries(changes)) {
      if (value) next.set(key, value)
      else next.delete(key)
    }
    if (!('page' in changes)) next.delete('page')
    setSearchParams(next)
  }

  const products = productsQuery.data?.products ?? []
  const willHide = target?.status === 'ACTIVE'

  function confirmToggle() {
    if (!target) return

    setActionError(null)
    updateProduct.mutate(
      { id: target.id, payload: { status: willHide ? 'INACTIVE' : 'ACTIVE' } },
      {
        onError: (error) => {
          setActionError(normalizeApiError(error).message)
          setTarget(null)
        },
        onSuccess: () => {
          setNotice(willHide ? `Đã ẩn sản phẩm "${target.name}".` : `Đã hiển thị sản phẩm "${target.name}".`)
          setTarget(null)
        },
      },
    )
  }

  return (
    <Box as="section">
      <HStack flexWrap="wrap" gap="3" justify="space-between" mb="6">
        <Box>
          <Heading as="h1" color="text.heading" size="2xl">
            Sản phẩm
          </Heading>
          <Text color="text.muted" mt="1">
            Quản lý bó hoa hiển thị trên cửa hàng.
          </Text>
        </Box>
        <PrimaryButton asChild>
          <Link to="/admin/products/new">
            <Plus aria-hidden size={18} />
            Thêm sản phẩm
          </Link>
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
            aria-label="Lọc theo trạng thái"
            onChange={(event) => updateParams({ status: event.currentTarget.value })}
            value={params.status ?? ''}
          >
            <option value="">Tất cả trạng thái</option>
            {productStatusValues.map((status) => (
              <option key={status} value={status}>
                {productStatusLabels[status]}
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
        {actionError ? (
          <Text
            borderColor="primary.main"
            borderRadius="lg"
            borderWidth="1px"
            color="text.body"
            fontSize="sm"
            mb="4"
            p="3"
            role="alert"
          >
            {actionError}
          </Text>
        ) : null}
      </Box>

      <Box
        aria-busy={productsQuery.isFetching}
        bg="surface.card"
        borderColor="border.default"
        borderRadius="xl"
        borderWidth="1px"
        overflowX="auto"
      >
        {productsQuery.isPending ? (
          <Text color="text.muted" p="8" role="status" textAlign="center">
            Đang tải danh sách sản phẩm…
          </Text>
        ) : productsQuery.isError ? (
          <Box p="8" textAlign="center">
            <Text color="text.body" mb="4">
              {productsQuery.error.message}
            </Text>
            <PrimaryButton onClick={() => productsQuery.refetch()}>Thử lại</PrimaryButton>
          </Box>
        ) : products.length === 0 ? (
          <Text color="text.muted" p="8" role="status" textAlign="center">
            Không có sản phẩm phù hợp.
          </Text>
        ) : (
          <Table.Root opacity={productsQuery.isPlaceholderData ? 0.6 : 1} size="md">
            <Table.Caption srOnly>Danh sách sản phẩm</Table.Caption>
            <Table.Header>
              <Table.Row bg="background.secondary">
                <Table.ColumnHeader color="text.heading" w="16">
                  <span className="sr-only">Ảnh</span>
                </Table.ColumnHeader>
                <Table.ColumnHeader color="text.heading">Tên sản phẩm</Table.ColumnHeader>
                <Table.ColumnHeader color="text.heading">SKU</Table.ColumnHeader>
                <Table.ColumnHeader color="text.heading" textAlign="end">
                  Giá
                </Table.ColumnHeader>
                <Table.ColumnHeader color="text.heading">Trạng thái</Table.ColumnHeader>
                <Table.ColumnHeader color="text.heading" textAlign="end">
                  Thao tác
                </Table.ColumnHeader>
              </Table.Row>
            </Table.Header>
            <Table.Body>
              {products.map((product) => (
                <Table.Row bg="transparent" key={product.id}>
                  <Table.Cell>
                    <Thumbnail product={product} />
                  </Table.Cell>
                  <Table.Cell>
                    <Text color="text.heading" fontWeight="semibold">
                      {product.name}
                    </Text>
                    <Text color="text.muted" fontSize="xs">
                      {product.slug}
                    </Text>
                  </Table.Cell>
                  <Table.Cell color="text.body">{product.sku}</Table.Cell>
                  <Table.Cell color="text.body" textAlign="end">
                    {formatVnd(product.price)}
                  </Table.Cell>
                  <Table.Cell>
                    <StatusBadge status={product.status} />
                  </Table.Cell>
                  <Table.Cell>
                    <HStack gap="2" justify="flex-end">
                      <Button
                        aria-label={`Sửa sản phẩm ${product.name}`}
                        asChild
                        borderColor="border.default"
                        color="text.body"
                        size="sm"
                        variant="outline"
                      >
                        <Link to={`/admin/products/${product.id}/edit`}>
                          <Pencil aria-hidden size={14} />
                          Sửa
                        </Link>
                      </Button>
                      <Button
                        aria-label={`${product.status === 'ACTIVE' ? 'Ẩn' : 'Hiện'} sản phẩm ${product.name}`}
                        borderColor="border.default"
                        color="text.body"
                        onClick={() => {
                          setNotice(null)
                          setActionError(null)
                          setTarget(product)
                        }}
                        size="sm"
                        variant="outline"
                      >
                        {product.status === 'ACTIVE' ? 'Ẩn' : 'Hiện'}
                      </Button>
                    </HStack>
                  </Table.Cell>
                </Table.Row>
              ))}
            </Table.Body>
          </Table.Root>
        )}
      </Box>

      {productsQuery.data ? (
        <Box mt="6">
          <Pagination
            meta={productsQuery.data.meta}
            onPageChange={(page) => {
              updateParams({ page: String(page) })
              window.scrollTo({ top: 0 })
            }}
          />
        </Box>
      ) : null}

      <ConfirmDialog
        confirmLabel={willHide ? 'Ẩn sản phẩm' : 'Hiển thị sản phẩm'}
        description={
          willHide
            ? `Sản phẩm "${target?.name ?? ''}" sẽ không còn hiển thị trên cửa hàng.`
            : `Sản phẩm "${target?.name ?? ''}" sẽ hiển thị trở lại trên cửa hàng.`
        }
        loading={updateProduct.isPending}
        onCancel={() => setTarget(null)}
        onConfirm={confirmToggle}
        open={target !== null}
        title={willHide ? 'Ẩn sản phẩm?' : 'Hiển thị sản phẩm?'}
      />
    </Box>
  )
}

function Thumbnail({ product }: { product: AdminProductSummary }) {
  if (!product.primaryImage) {
    return (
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
    )
  }

  return (
    <img
      alt={product.primaryImage.altText ?? product.name}
      className="h-12 w-12 rounded-md object-cover"
      height={48}
      loading="lazy"
      src={product.primaryImage.secureUrl}
      width={48}
    />
  )
}
