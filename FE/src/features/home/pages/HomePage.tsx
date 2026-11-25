import { Box, Heading, HStack, Text, VStack } from '@chakra-ui/react'
import { Link } from 'react-router-dom'

import { ProductCard } from '@/features/catalog/components/ProductCard'
import { useCategoriesQuery, useProductsQuery } from '@/features/catalog/hooks/useCatalogQueries'
import { PrimaryButton } from '@/shared/ui/PrimaryButton'

const FEATURED_PARAMS = { limit: 8, page: 1, sort: 'newest' } as const

export function HomePage() {
  return (
    <>
      <HeroBanner />
      <CategorySection />
      <FeaturedProducts />
    </>
  )
}

function HeroBanner() {
  return (
    <Box as="section" py={{ base: '10', md: '16' }}>
      <Box
        bg="background.secondary"
        borderColor="border.default"
        borderRadius={{ base: '2xl', md: '3xl' }}
        borderWidth="1px"
        p={{ base: '7', md: '14' }}
      >
        <VStack align="start" gap="6" maxW="2xl">
          <Text className="text-sm font-bold uppercase tracking-[0.2em] text-primary-main">
            BloomCraft
          </Text>
          <Heading
            as="h1"
            color="text.heading"
            letterSpacing="tight"
            size={{ base: '4xl', md: '6xl' }}
          >
            Những bó hoa tinh tế, dành cho mỗi câu chuyện.
          </Heading>
          <Text color="text.muted" fontSize={{ base: 'lg', md: 'xl' }}>
            Khám phá các bó hoa được chăm chút từng chi tiết, sẵn sàng gửi tặng người thương
            trong những dịp đáng nhớ.
          </Text>
          <PrimaryButton asChild size="lg">
            <Link to="/products">Khám phá bộ sưu tập</Link>
          </PrimaryButton>
        </VStack>
      </Box>
    </Box>
  )
}

function CategorySection() {
  const query = useCategoriesQuery()
  const categories = query.data ?? []

  if (categories.length === 0) return null

  return (
    <Box as="section" aria-labelledby="home-categories" pb={{ base: '8', md: '12' }}>
      <Heading as="h2" color="text.heading" id="home-categories" mb="4" size="2xl">
        Danh mục
      </Heading>
      <HStack flexWrap="wrap" gap="3">
        {categories.map((category) => (
          <Link
            className="rounded-full border border-border-default bg-surface-card px-5 py-2 text-sm font-medium text-text-heading no-underline transition-colors hover:bg-accent-peach hover:text-accent-onPeach focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-main motion-reduce:transition-none"
            key={category.id}
            to={`/products?category=${encodeURIComponent(category.slug)}`}
          >
            {category.name}
          </Link>
        ))}
      </HStack>
    </Box>
  )
}

function FeaturedProducts() {
  const query = useProductsQuery(FEATURED_PARAMS)
  const products = query.data?.products ?? []

  if (query.isError || (query.isSuccess && products.length === 0)) return null

  return (
    <Box as="section" aria-labelledby="home-featured" pb={{ base: '12', md: '20' }}>
      <HStack justify="space-between" mb="4">
        <Heading as="h2" color="text.heading" id="home-featured" size="2xl">
          Sản phẩm nổi bật
        </Heading>
        <Link
          className="text-sm font-medium text-primary-main hover:underline"
          to="/products"
        >
          Xem tất cả
        </Link>
      </HStack>

      {query.isPending ? (
        <Box aria-label="Đang tải sản phẩm" role="status">
          <Text color="text.muted">Đang tải sản phẩm...</Text>
        </Box>
      ) : (
        <Box
          display="grid"
          gap={{ base: '4', md: '6' }}
          gridTemplateColumns={{
            base: 'repeat(2, minmax(0, 1fr))',
            lg: 'repeat(4, minmax(0, 1fr))',
          }}
        >
          {products.map((product) => (
            <ProductCard key={product.id} product={product} />
          ))}
        </Box>
      )}
    </Box>
  )
}
