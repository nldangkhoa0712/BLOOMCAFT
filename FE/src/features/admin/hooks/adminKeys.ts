import type { AdminProductListParams } from '@/features/admin/types/admin'

export const adminKeys = {
  all: ['admin', 'catalog'] as const,
  banners: () => [...adminKeys.all, 'banners'] as const,
  categories: () => [...adminKeys.all, 'categories'] as const,
  product: (id: string) => [...adminKeys.all, 'product', id] as const,
  products: (params: AdminProductListParams) => [...adminKeys.all, 'products', params] as const,
  productsRoot: () => [...adminKeys.all, 'products'] as const,
}
