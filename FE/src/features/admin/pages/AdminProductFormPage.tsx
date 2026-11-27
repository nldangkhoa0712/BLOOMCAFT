import { Box, Heading, Text, VStack } from '@chakra-ui/react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'

import { ProductForm } from '@/features/admin/components/ProductForm'
import { ProductImageManager } from '@/features/admin/components/ProductImageManager'
import {
  useAdminCategoriesQuery,
  useAdminProductQuery,
  useCreateProductMutation,
  useUpdateProductMutation,
} from '@/features/admin/hooks/useAdminCatalog'
import { type ProductFormValues, toProductPayload } from '@/features/admin/schemas/adminSchemas'
import type { AdminProductDetail } from '@/features/admin/types/admin'
import { normalizeApiError } from '@/shared/api/errors'
import { PrimaryButton } from '@/shared/ui/PrimaryButton'

const emptyValues: ProductFormValues = {
  categoryIds: [],
  description: '',
  name: '',
  price: '',
  sku: '',
  slug: '',
  status: 'DRAFT',
}

function toFormValues(product: AdminProductDetail): ProductFormValues {
  return {
    categoryIds: product.categoryIds,
    description: product.description ?? '',
    name: product.name,
    price: String(Number(product.price)),
    sku: product.sku,
    slug: product.slug,
    status: product.status,
  }
}

export function AdminProductFormPage() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const location = useLocation()
  const notice = (location.state as { notice?: string } | null)?.notice

  const isEdit = Boolean(id)
  const categoriesQuery = useAdminCategoriesQuery()
  const productQuery = useAdminProductQuery(id)
  const createProduct = useCreateProductMutation()
  const updateProduct = useUpdateProductMutation()

  const title = isEdit ? 'Chỉnh sửa sản phẩm' : 'Thêm sản phẩm'

  if (isEdit && productQuery.isPending) {
    return (
      <Text color="text.muted" role="status">
        Đang tải sản phẩm…
      </Text>
    )
  }

  if (isEdit && productQuery.isError) {
    const loadError = normalizeApiError(productQuery.error)

    return (
      <VStack align="start" gap="4" role="alert">
        <Heading as="h1" color="text.heading" size="xl">
          {loadError.status === 404 ? 'Không tìm thấy sản phẩm' : 'Không tải được sản phẩm'}
        </Heading>
        <Text color="text.muted">{loadError.message}</Text>
        <PrimaryButton onClick={() => navigate('/admin/products')}>Về danh sách sản phẩm</PrimaryButton>
      </VStack>
    )
  }

  const product = isEdit ? productQuery.data : undefined

  async function handleSubmit(values: ProductFormValues) {
    const payload = toProductPayload(values)

    if (product) {
      await updateProduct.mutateAsync({ id: product.id, payload })
      return
    }

    const created = await createProduct.mutateAsync(payload)
    navigate(`/admin/products/${created.id}/edit`, {
      replace: true,
      state: { notice: 'Đã tạo sản phẩm. Bạn có thể tải ảnh lên bên dưới.' },
    })
  }

  return (
    <VStack align="stretch" as="section" gap="6" maxW="5xl">
      <Box>
        <Heading as="h1" color="text.heading" size="2xl">
          {title}
        </Heading>
        {product ? (
          <Text color="text.muted" mt="1">
            {product.name}
          </Text>
        ) : null}
      </Box>

      {notice ? (
        <Text bg="accent.sage" borderRadius="lg" color="accent.onSage" fontSize="sm" p="3" role="status">
          {notice}
        </Text>
      ) : null}

      <Box
        bg="surface.card"
        borderColor="border.default"
        borderRadius="xl"
        borderWidth="1px"
        p={{ base: '4', md: '6' }}
      >
        <ProductForm
          categories={categoriesQuery.data ?? []}
          defaultValues={product ? toFormValues(product) : emptyValues}
          key={product?.id ?? 'new'}
          mode={isEdit ? 'edit' : 'create'}
          onSubmit={handleSubmit}
        />
      </Box>

      {product ? (
        <ProductImageManager images={product.images} productId={product.id} productName={product.name} />
      ) : (
        <Text color="text.muted" fontSize="sm">
          Bạn có thể tải ảnh lên sau khi tạo sản phẩm.
        </Text>
      )}
    </VStack>
  )
}
