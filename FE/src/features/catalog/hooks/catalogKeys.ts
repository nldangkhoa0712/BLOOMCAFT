import type { ProductListParams } from '@/features/catalog/types/catalog'

export const catalogKeys = {
  all: ['catalog'] as const,
  categories: () => [...catalogKeys.all, 'categories'] as const,
  product: (slug: string) => [...catalogKeys.all, 'product', slug] as const,
  products: (params: ProductListParams) => [...catalogKeys.all, 'products', params] as const,
}
