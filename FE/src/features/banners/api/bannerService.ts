import type { AxiosInstance } from 'axios'
import { z } from 'zod'

import type { Banner } from '@/features/banners/types/banner'
import { apiClient } from '@/shared/api/client'
import { apiSuccessSchema } from '@/shared/api/contracts'
import { normalizeApiError } from '@/shared/api/errors'

export const bannerSchema = z.object({
  id: z.string().uuid(),
  imageUrl: z.string().url(),
  subtitle: z.string().nullable(),
  title: z.string(),
})

const bannersResponseSchema = apiSuccessSchema(z.array(bannerSchema))

export function createBannerService(client: AxiosInstance) {
  return {
    async listBanners(): Promise<Banner[]> {
      try {
        const response = await client.get('/api/v1/banners')
        return bannersResponseSchema.parse(response.data).data
      } catch (error) {
        throw normalizeApiError(error)
      }
    },
  }
}

export const bannerService = createBannerService(apiClient)
