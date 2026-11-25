import { Box, Heading, Text } from '@chakra-ui/react'
import { useSearchParams } from 'react-router-dom'

import { Pagination } from '@/features/catalog/components/Pagination'
import { ProductCard } from '@/features/catalog/components/ProductCard'
import { ProductFilters } from '@/features/catalog/components/ProductFilters'
import { useCategoriesQuery, useProductsQuery } from '@/features/catalog/hooks/useCatalogQueries'
import type { ProductListParams, ProductSort } from '@/features/catalog/types/catalog'
import { PrimaryButton } from '@/shared/ui/PrimaryButton'

const PAGE_SIZE = 12
const sortValues: ProductSort[] = ['newest', 'price_asc', 'price_desc']

function readParams(searchParams: URLSearchParams): ProductListParams {
  const page = Number(searchParams.get('page'))
  const sort = searchParams.get('sort') as ProductSort | null

  return {
    category: searchParams.get('category') || undefined,
    limit: PAGE_SIZE,
    page: Number.isInteger(page) && page > 0 ? page : 1,
    search: searchParams.get('search') || undefined,
    sort: sort && sortValues.includes(sort) ? sort : 'newest',
  }
}

export function ProductListPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const params = readParams(searchParams)
  const productsQuery = useProductsQuery(params)
  const categoriesQuery = useCategoriesQuery()

  function updateParams(changes: Partial<Record<'category' | 'page' | 'search' | 'sort', string>>) {
    const next = new URLSearchParams(searchParams)
    for (const [key, value] of Object.entries(changes)) {
      if (value) next.set(key, value)
      else next.delete(key)
    }
    if (!('page' in changes)) next.delete('page')
    setSearchParams(next)
  }

  const products = productsQuery.data?.products ?? []

  return (
    <Box as="section" py={{ base: '8', md: '12' }}>
      <Box mb="8">
        <Heading as="h1" color="text.heading" size={{ base: '3xl', md: '4xl' }}>
          Bó hoa BloomCraft
        </Heading>
        <Text color="text.muted" mt="2">
          Chọn một bó hoa được các florist chăm chút cho từng dịp đặc biệt.
        </Text>
      </Box>

      <ProductFilters
        categories={categoriesQuery.data ?? []}
        category={params.category}
        onCategoryChange={(category) => updateParams({ category: category ?? '' })}
        onSearchChange={(search) => updateParams({ search })}
        onSortChange={(sort) => updateParams({ sort: sort === 'newest' ? '' : sort })}
        search={params.search ?? ''}
        sort={params.sort ?? 'newest'}
      />

      <Box aria-busy={productsQuery.isFetching} mt="8">
        {productsQuery.isPending ? (
          <ProductGridSkeleton />
        ) : productsQuery.isError ? (
          <StateMessage
            action={<PrimaryButton onClick={() => productsQuery.refetch()}>Thử lại</PrimaryButton>}
            description={productsQuery.error.message}
            title="Không tải được danh sách sản phẩm"
          />
        ) : products.length === 0 ? (
          <StateMessage
            description="Hãy thử đổi từ khóa hoặc chọn danh mục khác."
            title="Chưa có sản phẩm phù hợp"
          />
        ) : (
          <Box
            display="grid"
            gap={{ base: '4', md: '6' }}
            gridTemplateColumns={{
              base: 'repeat(2, minmax(0, 1fr))',
              lg: 'repeat(4, minmax(0, 1fr))',
              md: 'repeat(3, minmax(0, 1fr))',
            }}
            opacity={productsQuery.isPlaceholderData ? 0.6 : 1}
          >
            {products.map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </Box>
        )}
      </Box>

      {productsQuery.data ? (
        <Box mt="10">
          <Pagination
            meta={productsQuery.data.meta}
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

function ProductGridSkeleton() {
  return (
    <Box
      aria-label="Đang tải sản phẩm"
      display="grid"
      gap={{ base: '4', md: '6' }}
      gridTemplateColumns={{
        base: 'repeat(2, minmax(0, 1fr))',
        lg: 'repeat(4, minmax(0, 1fr))',
        md: 'repeat(3, minmax(0, 1fr))',
      }}
      role="status"
    >
      {Array.from({ length: 8 }, (_, index) => (
        <Box
          aspectRatio="4 / 6"
          bg="background.secondary"
          borderRadius="2xl"
          className="motion-safe:animate-pulse"
          key={index}
        />
      ))}
    </Box>
  )
}

function StateMessage({
  action,
  description,
  title,
}: {
  action?: React.ReactNode
  description: string
  title: string
}) {
  return (
    <Box
      bg="surface.card"
      borderColor="border.default"
      borderRadius="2xl"
      borderWidth="1px"
      p="10"
      role="status"
      textAlign="center"
    >
      <Heading as="h2" color="text.heading" size="lg">
        {title}
      </Heading>
      <Text color="text.muted" mt="2">
        {description}
      </Text>
      {action ? <Box mt="5">{action}</Box> : null}
    </Box>
  )
}
