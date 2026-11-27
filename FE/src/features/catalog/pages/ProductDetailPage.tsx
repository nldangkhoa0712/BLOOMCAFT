import { Badge, Box, Heading, HStack, Text } from '@chakra-ui/react'
import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'

import { AddToCartPanel } from '@/features/cart/components/AddToCartPanel'
import { ProductImagePlaceholder } from '@/features/catalog/components/ProductCard'
import { useProductQuery } from '@/features/catalog/hooks/useCatalogQueries'
import { AppApiError } from '@/shared/api/errors'
import { formatVnd } from '@/shared/lib/formatPrice'
import { PrimaryButton } from '@/shared/ui/PrimaryButton'

export function ProductDetailPage() {
  const { slug = '' } = useParams()
  const query = useProductQuery(slug)
  const [selectedId, setSelectedId] = useState<string | null>(null)

  if (query.isPending) {
    return (
      <Box aria-label="Đang tải sản phẩm" py="16" role="status" textAlign="center">
        <Text color="text.muted">Đang tải sản phẩm...</Text>
      </Box>
    )
  }

  if (query.isError) {
    const notFound =
      query.error instanceof AppApiError && query.error.code === 'PRODUCT_NOT_FOUND'
    return (
      <Box py="16" role="alert" textAlign="center">
        <Heading as="h1" color="text.heading" size="2xl">
          {notFound ? 'Không tìm thấy sản phẩm' : 'Không tải được sản phẩm'}
        </Heading>
        <Text color="text.muted" mt="2">
          {notFound ? 'Sản phẩm có thể đã ngừng bán hoặc đường dẫn không đúng.' : query.error.message}
        </Text>
        <HStack gap="3" justify="center" mt="6">
          {notFound ? null : (
            <PrimaryButton onClick={() => query.refetch()}>Thử lại</PrimaryButton>
          )}
          <PrimaryButton asChild>
            <Link to="/products">Xem tất cả sản phẩm</Link>
          </PrimaryButton>
        </HStack>
      </Box>
    )
  }

  const product = query.data
  const activeImage =
    product.images.find((image) => image.id === selectedId) ?? product.images[0] ?? null

  return (
    <Box as="article" py={{ base: '8', md: '12' }}>
      <Link
        className="mb-6 inline-block text-sm font-medium text-primary-main"
        to="/products"
      >
        ← Quay lại danh sách
      </Link>

      <Box
        display="grid"
        gap={{ base: '8', md: '12' }}
        gridTemplateColumns={{ base: '1fr', md: 'repeat(2, minmax(0, 1fr))' }}
      >
        <Box>
          <Box
            aspectRatio="4 / 5"
            borderColor="border.default"
            borderRadius="3xl"
            borderWidth="1px"
            overflow="hidden"
          >
            {activeImage ? (
              <img
                alt={activeImage.altText ?? product.name}
                className="h-full w-full object-cover"
                src={activeImage.secureUrl}
              />
            ) : (
              <ProductImagePlaceholder />
            )}
          </Box>

          {product.images.length > 1 ? (
            <HStack aria-label="Ảnh sản phẩm" gap="2" mt="3" role="group">
              {product.images.map((image, index) => {
                const selected = image.id === activeImage?.id
                return (
                  <Box
                    aria-label={`Xem ảnh ${index + 1}`}
                    aria-pressed={selected}
                    as="button"
                    borderColor={selected ? 'primary.main' : 'border.default'}
                    borderRadius="lg"
                    borderWidth="2px"
                    h="16"
                    key={image.id}
                    onClick={() => setSelectedId(image.id)}
                    overflow="hidden"
                    w="16"
                    _focusVisible={{ outlineColor: 'primary.main' }}
                  >
                    <img
                      alt=""
                      className="h-full w-full object-cover"
                      loading="lazy"
                      src={image.secureUrl}
                    />
                  </Box>
                )
              })}
            </HStack>
          ) : null}
        </Box>

        <Box>
          <HStack flexWrap="wrap" gap="2" mb="3">
            {product.categories.map((category) => (
              <Badge
                bg="accent.lavender"
                borderRadius="full"
                color="text.heading"
                key={category.id}
              >
                {category.name}
              </Badge>
            ))}
          </HStack>
          <Heading as="h1" color="text.heading" size={{ base: '3xl', md: '5xl' }}>
            {product.name}
          </Heading>
          <Text color="primary.main" fontSize="2xl" fontWeight="semibold" mt="4">
            {formatVnd(product.price)}
          </Text>
          {product.description ? (
            <Text color="text.body" lineHeight="tall" mt="6" whiteSpace="pre-line">
              {product.description}
            </Text>
          ) : null}
          <AddToCartPanel
            availableQuantity={product.availableQuantity}
            productId={product.id}
            productName={product.name}
          />
        </Box>
      </Box>
    </Box>
  )
}
