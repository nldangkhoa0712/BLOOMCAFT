import type { AxiosInstance } from 'axios'
import { z } from 'zod'

import type {
  Category,
  ProductDetail,
  ProductListParams,
  ProductListResult,
} from '@/features/catalog/types/catalog'
import { apiClient } from '@/shared/api/client'
import { apiSuccessSchema } from '@/shared/api/contracts'
import { normalizeApiError } from '@/shared/api/errors'

const productImageSchema = z.object({
  altText: z.string().nullable(),
  secureUrl: z.string().url(),
})

const productSummarySchema = z.object({
  availableQuantity: z.number().int().nonnegative(),
  description: z.string().nullable(),
  id: z.string().uuid(),
  name: z.string(),
  price: z.string(),
  primaryImage: productImageSchema.nullable(),
  slug: z.string(),
})

const paginationMetaSchema = z.object({
  hasNextPage: z.boolean(),
  hasPreviousPage: z.boolean(),
  limit: z.number().int(),
  page: z.number().int(),
  totalItems: z.number().int(),
  totalPages: z.number().int(),
})

const productListResponseSchema = apiSuccessSchema(z.array(productSummarySchema)).extend({
  meta: paginationMetaSchema,
})

const productDetailSchema = z.object({
  availableQuantity: z.number().int().nonnegative(),
  categories: z.array(z.object({ id: z.string().uuid(), name: z.string(), slug: z.string() })),
  description: z.string().nullable(),
  id: z.string().uuid(),
  images: z.array(
    productImageSchema.extend({
      id: z.string().uuid(),
      isPrimary: z.boolean(),
      sortOrder: z.number().int(),
    }),
  ),
  name: z.string(),
  price: z.string(),
  slug: z.string(),
})

const categorySchema = z.object({
  description: z.string().nullable(),
  id: z.string().uuid(),
  name: z.string(),
  parentId: z.string().uuid().nullable(),
  slug: z.string(),
})

const productDetailResponseSchema = apiSuccessSchema(productDetailSchema)
const categoriesResponseSchema = apiSuccessSchema(z.array(categorySchema))

export function createCatalogService(client: AxiosInstance) {
  return {
    async listCategories(): Promise<Category[]> {
      try {
        const response = await client.get('/api/v1/catalog/categories', {
          skipAuth: true,
          skipAuthRefresh: true,
        })
        return categoriesResponseSchema.parse(response.data).data
      } catch (error) {
        throw normalizeApiError(error)
      }
    },

    async listProducts(params: ProductListParams = {}): Promise<ProductListResult> {
      try {
        const response = await client.get('/api/v1/catalog/products', {
          params,
          skipAuth: true,
          skipAuthRefresh: true,
        })
        const parsed = productListResponseSchema.parse(response.data)
        return { meta: parsed.meta, products: parsed.data }
      } catch (error) {
        throw normalizeApiError(error)
      }
    },

    async getProduct(slug: string): Promise<ProductDetail> {
      try {
        const response = await client.get(
          `/api/v1/catalog/products/${encodeURIComponent(slug)}`,
          { skipAuth: true, skipAuthRefresh: true },
        )
        return productDetailResponseSchema.parse(response.data).data
      } catch (error) {
        throw normalizeApiError(error)
      }
    },
  }
}

export const catalogService = createCatalogService(apiClient)
