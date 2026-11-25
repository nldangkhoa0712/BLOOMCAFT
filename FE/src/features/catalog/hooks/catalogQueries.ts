import { keepPreviousData, queryOptions } from '@tanstack/react-query'

import { catalogService } from '@/features/catalog/api/catalogService'
import { catalogKeys } from '@/features/catalog/hooks/catalogKeys'
import type { ProductListParams } from '@/features/catalog/types/catalog'

export const categoriesQueryOptions = () =>
  queryOptions({
    queryFn: () => catalogService.listCategories(),
    queryKey: catalogKeys.categories(),
    staleTime: 5 * 60_000,
  })

export const productsQueryOptions = (params: ProductListParams) =>
  queryOptions({
    placeholderData: keepPreviousData,
    queryFn: () => catalogService.listProducts(params),
    queryKey: catalogKeys.products(params),
  })

export const productQueryOptions = (slug: string) =>
  queryOptions({
    queryFn: () => catalogService.getProduct(slug),
    queryKey: catalogKeys.product(slug),
  })
