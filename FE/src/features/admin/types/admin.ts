import type { PaginationMeta } from '@/features/catalog/types/catalog'

export type ProductStatus = 'ACTIVE' | 'DRAFT' | 'INACTIVE'

export interface AdminProductImage {
  altText: string | null
  id: string
  isPrimary: boolean
  secureUrl: string
  sortOrder: number
}

export interface AdminProductSummary {
  createdAt: string
  description: string | null
  id: string
  name: string
  price: string
  primaryImage: { altText: string | null; secureUrl: string } | null
  sku: string
  slug: string
  status: ProductStatus
  updatedAt: string
}

export interface AdminProductDetail {
  categoryIds: string[]
  createdAt: string
  description: string | null
  id: string
  images: AdminProductImage[]
  name: string
  price: string
  sku: string
  slug: string
  status: ProductStatus
  updatedAt: string
}

export interface AdminCategory {
  createdAt: string
  description: string | null
  id: string
  isActive: boolean
  name: string
  parentId: string | null
  slug: string
  updatedAt: string
}

export interface AdminProductListParams {
  limit?: number
  page?: number
  search?: string
  status?: ProductStatus
}

export interface AdminProductListResult {
  meta: PaginationMeta
  products: AdminProductSummary[]
}

export interface ProductPayload {
  categoryIds: string[]
  description: string | null
  name: string
  price: number
  sku: string
  slug: string
  status: ProductStatus
}

export interface CategoryPayload {
  description: string | null
  isActive: boolean
  name: string
  parentId: string | null
  slug: string
}

export interface UpdateImagePayload {
  altText?: string | null
  isPrimary?: true
}
