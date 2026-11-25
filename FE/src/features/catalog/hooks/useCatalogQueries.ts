import { useQuery } from '@tanstack/react-query'

import {
  categoriesQueryOptions,
  productQueryOptions,
  productsQueryOptions,
} from '@/features/catalog/hooks/catalogQueries'
import type { ProductListParams } from '@/features/catalog/types/catalog'

export function useCategoriesQuery() {
  return useQuery(categoriesQueryOptions())
}

export function useProductsQuery(params: ProductListParams) {
  return useQuery(productsQueryOptions(params))
}

export function useProductQuery(slug: string) {
  return useQuery(productQueryOptions(slug))
}
