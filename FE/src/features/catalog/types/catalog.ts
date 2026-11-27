export type ProductSort = 'newest' | 'price_asc' | 'price_desc'

export interface ProductImage {
  altText: string | null
  secureUrl: string
}

export interface ProductSummary {
  /** Số lượng còn có thể đặt (tồn thực tế trừ phần đã giữ chỗ). 0 = hết hàng. */
  availableQuantity: number
  description: string | null
  id: string
  name: string
  price: string
  primaryImage: ProductImage | null
  slug: string
}

export interface ProductGalleryImage extends ProductImage {
  id: string
  isPrimary: boolean
  sortOrder: number
}

export interface ProductCategoryRef {
  id: string
  name: string
  slug: string
}

export interface ProductDetail {
  availableQuantity: number
  categories: ProductCategoryRef[]
  description: string | null
  id: string
  images: ProductGalleryImage[]
  name: string
  price: string
  slug: string
}

export interface Category extends ProductCategoryRef {
  description: string | null
  parentId: string | null
}

export interface PaginationMeta {
  hasNextPage: boolean
  hasPreviousPage: boolean
  limit: number
  page: number
  totalItems: number
  totalPages: number
}

export interface ProductListParams {
  category?: string
  limit?: number
  page?: number
  search?: string
  sort?: ProductSort
}

export interface ProductListResult {
  meta: PaginationMeta
  products: ProductSummary[]
}
