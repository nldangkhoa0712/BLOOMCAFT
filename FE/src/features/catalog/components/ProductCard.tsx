import { Badge, Box, Heading, Text } from '@chakra-ui/react'
import { Link } from 'react-router-dom'

import type { ProductSummary } from '@/features/catalog/types/catalog'
import { formatVnd } from '@/shared/lib/formatPrice'

export function ProductImagePlaceholder() {
  return (
    <Box
      alignItems="center"
      bg="background.secondary"
      color="text.muted"
      display="flex"
      fontSize="sm"
      h="full"
      justifyContent="center"
      w="full"
    >
      Chưa có hình ảnh
    </Box>
  )
}

export function ProductCard({ product }: { product: ProductSummary }) {
  return (
    <Box
      as="article"
      bg="surface.card"
      borderColor="border.default"
      borderRadius="2xl"
      borderWidth="1px"
      overflow="hidden"
      transitionDuration="fast"
      transitionProperty="border-color, transform"
      _focusWithin={{ borderColor: 'primary.main' }}
      _hover={{ borderColor: 'primary.main', transform: 'translateY(-2px)' }}
      className="motion-reduce:transition-none motion-reduce:hover:transform-none"
    >
      <Link
        className="block no-underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-main"
        to={`/products/${encodeURIComponent(product.slug)}`}
      >
        <Box aspectRatio="4 / 5" overflow="hidden" position="relative">
          {product.availableQuantity === 0 ? (
            <Badge
              bg="background.secondary"
              borderColor="border.default"
              borderRadius="full"
              borderWidth="1px"
              color="text.heading"
              left="3"
              position="absolute"
              px="3"
              top="3"
              zIndex="1"
            >
              Hết hàng
            </Badge>
          ) : null}
          {product.primaryImage ? (
            <img
              alt={product.primaryImage.altText ?? product.name}
              className="h-full w-full object-cover"
              loading="lazy"
              src={product.primaryImage.secureUrl}
            />
          ) : (
            <ProductImagePlaceholder />
          )}
        </Box>
        <Box p="4">
          <Heading as="h3" color="text.heading" lineClamp="2" size="md">
            {product.name}
          </Heading>
          <Text color="primary.main" fontWeight="semibold" mt="2">
            {formatVnd(product.price)}
          </Text>
        </Box>
      </Link>
    </Box>
  )
}
