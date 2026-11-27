import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { adminCatalogService } from '@/features/admin/api/adminCatalogService'
import { adminKeys } from '@/features/admin/hooks/adminKeys'
import type {
  AdminProductListParams,
  CategoryPayload,
  ProductPayload,
  UpdateImagePayload,
} from '@/features/admin/types/admin'
import { catalogKeys } from '@/features/catalog/hooks/catalogKeys'

export function useAdminCategoriesQuery() {
  return useQuery({
    queryFn: () => adminCatalogService.listCategories(),
    queryKey: adminKeys.categories(),
  })
}

export function useAdminProductsQuery(params: AdminProductListParams) {
  return useQuery({
    placeholderData: keepPreviousData,
    queryFn: () => adminCatalogService.listProducts(params),
    queryKey: adminKeys.products(params),
  })
}

export function useAdminProductQuery(id: string | undefined) {
  return useQuery({
    enabled: Boolean(id),
    queryFn: () => adminCatalogService.getProduct(id as string),
    queryKey: adminKeys.product(id ?? ''),
  })
}

/** Sau mỗi thay đổi của admin, làm mới cả cache admin lẫn catalog công khai. */
function useInvalidateCatalog() {
  const queryClient = useQueryClient()

  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: adminKeys.all }),
      queryClient.invalidateQueries({ queryKey: catalogKeys.all }),
    ])
}

export function useCreateCategoryMutation() {
  const invalidate = useInvalidateCatalog()

  return useMutation({
    mutationFn: (payload: CategoryPayload) => adminCatalogService.createCategory(payload),
    onSuccess: invalidate,
  })
}

export function useUpdateCategoryMutation() {
  const invalidate = useInvalidateCatalog()

  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: Partial<CategoryPayload> }) =>
      adminCatalogService.updateCategory(id, payload),
    onSuccess: invalidate,
  })
}

export function useCreateProductMutation() {
  const invalidate = useInvalidateCatalog()

  return useMutation({
    mutationFn: (payload: ProductPayload) => adminCatalogService.createProduct(payload),
    onSuccess: invalidate,
  })
}

export function useUpdateProductMutation() {
  const invalidate = useInvalidateCatalog()

  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: Partial<ProductPayload> }) =>
      adminCatalogService.updateProduct(id, payload),
    onSuccess: invalidate,
  })
}

export function useUploadImageMutation(productId: string) {
  const invalidate = useInvalidateCatalog()

  return useMutation({
    mutationFn: ({ altText, file }: { altText?: string; file: File }) =>
      adminCatalogService.uploadImage(productId, file, altText),
    onSuccess: invalidate,
  })
}

export function useUpdateImageMutation(productId: string) {
  const invalidate = useInvalidateCatalog()

  return useMutation({
    mutationFn: ({ imageId, payload }: { imageId: string; payload: UpdateImagePayload }) =>
      adminCatalogService.updateImage(productId, imageId, payload),
    onSuccess: invalidate,
  })
}

export function useReorderImagesMutation(productId: string) {
  const invalidate = useInvalidateCatalog()

  return useMutation({
    mutationFn: (imageIds: string[]) => adminCatalogService.reorderImages(productId, imageIds),
    onSuccess: invalidate,
  })
}

export function useDeleteImageMutation(productId: string) {
  const invalidate = useInvalidateCatalog()

  return useMutation({
    mutationFn: (imageId: string) => adminCatalogService.deleteImage(productId, imageId),
    onSuccess: invalidate,
  })
}
