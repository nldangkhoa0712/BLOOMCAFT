import type { AxiosInstance } from 'axios'
import { z } from 'zod'

import { bannerSchema } from '@/features/banners/api/bannerService'
import type { AdminBanner, CreateBannerPayload, UpdateBannerPayload } from '@/features/banners/types/banner'
import { apiClient } from '@/shared/api/client'
import { apiSuccessSchema, statusSuccessSchema } from '@/shared/api/contracts'
import { normalizeApiError } from '@/shared/api/errors'

const adminBannerSchema = bannerSchema.extend({
  createdAt: z.string(),
  isActive: z.boolean(),
  sortOrder: z.number().int(),
  updatedAt: z.string(),
})

const bannerResponseSchema = apiSuccessSchema(adminBannerSchema)
const bannersResponseSchema = apiSuccessSchema(z.array(adminBannerSchema))

const bannersPath = '/api/v1/admin/banners'

export function createAdminBannerService(client: AxiosInstance) {
  return {
    async listBanners(): Promise<AdminBanner[]> {
      try {
        const response = await client.get(bannersPath)
        return bannersResponseSchema.parse(response.data).data
      } catch (error) {
        throw normalizeApiError(error)
      }
    },

    async createBanner(payload: CreateBannerPayload): Promise<AdminBanner> {
      try {
        const body = new FormData()
        body.append('image', payload.file)
        body.append('title', payload.title)
        if (payload.subtitle) body.append('subtitle', payload.subtitle)
        body.append('isActive', String(payload.isActive))

        const response = await client.post(bannersPath, body)
        return bannerResponseSchema.parse(response.data).data
      } catch (error) {
        throw normalizeApiError(error)
      }
    },

    async updateBanner(id: string, payload: UpdateBannerPayload): Promise<AdminBanner> {
      try {
        const response = await client.patch(`${bannersPath}/${encodeURIComponent(id)}`, payload)
        return bannerResponseSchema.parse(response.data).data
      } catch (error) {
        throw normalizeApiError(error)
      }
    },

    async replaceImage(id: string, file: File): Promise<AdminBanner> {
      try {
        const body = new FormData()
        body.append('image', file)

        const response = await client.put(`${bannersPath}/${encodeURIComponent(id)}/image`, body)
        return bannerResponseSchema.parse(response.data).data
      } catch (error) {
        throw normalizeApiError(error)
      }
    },

    async reorderBanners(bannerIds: string[]): Promise<AdminBanner[]> {
      try {
        const response = await client.put(`${bannersPath}/order`, { bannerIds })
        return bannersResponseSchema.parse(response.data).data
      } catch (error) {
        throw normalizeApiError(error)
      }
    },

    async deleteBanner(id: string): Promise<void> {
      try {
        const response = await client.delete(`${bannersPath}/${encodeURIComponent(id)}`)
        statusSuccessSchema.parse(response.data)
      } catch (error) {
        throw normalizeApiError(error)
      }
    },
  }
}

export const adminBannerService = createAdminBannerService(apiClient)
