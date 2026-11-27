import type { AxiosInstance } from 'axios'
import { z } from 'zod'

import type {
  AdminCategory,
  AdminProductDetail,
  AdminProductImage,
  AdminProductListParams,
  AdminProductListResult,
  CategoryPayload,
  ProductPayload,
  UpdateImagePayload,
} from '@/features/admin/types/admin'
import { apiClient } from '@/shared/api/client'
import { apiSuccessSchema, statusSuccessSchema } from '@/shared/api/contracts'
import { normalizeApiError } from '@/shared/api/errors'

const productStatusSchema = z.enum(['ACTIVE', 'DRAFT', 'INACTIVE'])

const categorySchema = z.object({
  createdAt: z.string(),
  description: z.string().nullable(),
  id: z.string().uuid(),
  isActive: z.boolean(),
  name: z.string(),
  parentId: z.string().uuid().nullable(),
  slug: z.string(),
  updatedAt: z.string(),
})

const imageSchema = z.object({
  altText: z.string().nullable(),
  id: z.string().uuid(),
  isPrimary: z.boolean(),
  secureUrl: z.string().url(),
  sortOrder: z.number().int(),
})

const productSummarySchema = z.object({
  createdAt: z.string(),
  description: z.string().nullable(),
  id: z.string().uuid(),
  name: z.string(),
  price: z.string(),
  primaryImage: z.object({ altText: z.string().nullable(), secureUrl: z.string().url() }).nullable(),
  sku: z.string(),
  slug: z.string(),
  status: productStatusSchema,
  updatedAt: z.string(),
})

const productDetailSchema = productSummarySchema.omit({ primaryImage: true }).extend({
  categoryIds: z.array(z.string().uuid()),
  images: z.array(imageSchema),
})

const paginationMetaSchema = z.object({
  hasNextPage: z.boolean(),
  hasPreviousPage: z.boolean(),
  limit: z.number().int(),
  page: z.number().int(),
  totalItems: z.number().int(),
  totalPages: z.number().int(),
})

const categoriesResponseSchema = apiSuccessSchema(z.array(categorySchema))
const categoryResponseSchema = apiSuccessSchema(categorySchema)
const productListResponseSchema = apiSuccessSchema(z.array(productSummarySchema)).extend({
  meta: paginationMetaSchema,
})
const productDetailResponseSchema = apiSuccessSchema(productDetailSchema)
const imageResponseSchema = apiSuccessSchema(imageSchema)
const imagesResponseSchema = apiSuccessSchema(z.array(imageSchema))

const adminPath = '/api/v1/admin'

export function createAdminCatalogService(client: AxiosInstance) {
  return {
    async listCategories(): Promise<AdminCategory[]> {
      try {
        const response = await client.get(`${adminPath}/categories`)
        return categoriesResponseSchema.parse(response.data).data
      } catch (error) {
        throw normalizeApiError(error)
      }
    },

    async createCategory(payload: CategoryPayload): Promise<AdminCategory> {
      try {
        const response = await client.post(`${adminPath}/categories`, payload)
        return categoryResponseSchema.parse(response.data).data
      } catch (error) {
        throw normalizeApiError(error)
      }
    },

    async updateCategory(id: string, payload: Partial<CategoryPayload>): Promise<AdminCategory> {
      try {
        const response = await client.patch(`${adminPath}/categories/${encodeURIComponent(id)}`, payload)
        return categoryResponseSchema.parse(response.data).data
      } catch (error) {
        throw normalizeApiError(error)
      }
    },

    async listProducts(params: AdminProductListParams = {}): Promise<AdminProductListResult> {
      try {
        const response = await client.get(`${adminPath}/products`, { params })
        const parsed = productListResponseSchema.parse(response.data)
        return { meta: parsed.meta, products: parsed.data }
      } catch (error) {
        throw normalizeApiError(error)
      }
    },

    async getProduct(id: string): Promise<AdminProductDetail> {
      try {
        const response = await client.get(`${adminPath}/products/${encodeURIComponent(id)}`)
        return productDetailResponseSchema.parse(response.data).data
      } catch (error) {
        throw normalizeApiError(error)
      }
    },

    async createProduct(payload: ProductPayload): Promise<AdminProductDetail> {
      try {
        const response = await client.post(`${adminPath}/products`, payload)
        return productDetailResponseSchema.parse(response.data).data
      } catch (error) {
        throw normalizeApiError(error)
      }
    },

    async updateProduct(id: string, payload: Partial<ProductPayload>): Promise<AdminProductDetail> {
      try {
        const response = await client.patch(`${adminPath}/products/${encodeURIComponent(id)}`, payload)
        return productDetailResponseSchema.parse(response.data).data
      } catch (error) {
        throw normalizeApiError(error)
      }
    },

    async uploadImage(productId: string, file: File, altText?: string): Promise<AdminProductImage> {
      try {
        const body = new FormData()
        body.append('image', file)
        if (altText) body.append('altText', altText)

        const response = await client.post(
          `${adminPath}/products/${encodeURIComponent(productId)}/images`,
          body,
        )
        return imageResponseSchema.parse(response.data).data
      } catch (error) {
        throw normalizeApiError(error)
      }
    },

    async updateImage(
      productId: string,
      imageId: string,
      payload: UpdateImagePayload,
    ): Promise<AdminProductImage[]> {
      try {
        const response = await client.patch(
          `${adminPath}/products/${encodeURIComponent(productId)}/images/${encodeURIComponent(imageId)}`,
          payload,
        )
        return imagesResponseSchema.parse(response.data).data
      } catch (error) {
        throw normalizeApiError(error)
      }
    },

    async reorderImages(productId: string, imageIds: string[]): Promise<AdminProductImage[]> {
      try {
        const response = await client.put(
          `${adminPath}/products/${encodeURIComponent(productId)}/images/order`,
          { imageIds },
        )
        return imagesResponseSchema.parse(response.data).data
      } catch (error) {
        throw normalizeApiError(error)
      }
    },

    async deleteImage(productId: string, imageId: string): Promise<void> {
      try {
        const response = await client.delete(
          `${adminPath}/products/${encodeURIComponent(productId)}/images/${encodeURIComponent(imageId)}`,
        )
        statusSuccessSchema.parse(response.data)
      } catch (error) {
        throw normalizeApiError(error)
      }
    },
  }
}

export const adminCatalogService = createAdminCatalogService(apiClient)
