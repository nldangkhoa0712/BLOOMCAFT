import axios, { type InternalAxiosRequestConfig } from 'axios'
import { describe, expect, it } from 'vitest'

import { createBannerService } from '@/features/banners/api/bannerService'

function createClient(data: unknown, requests: InternalAxiosRequestConfig[] = []) {
  return axios.create({
    adapter: async (config) => {
      requests.push(config)
      return { config, data, headers: {}, status: 200, statusText: 'OK' }
    },
  })
}

const banner = {
  id: 'b75659a2-2a83-47a5-93ad-37ebfd2224cf',
  imageUrl: 'https://example.com/banner.jpg',
  subtitle: 'Mùa hoa mới',
  title: 'Bó hoa tinh tế',
}

describe('bannerService', () => {
  it('gọi GET /api/v1/banners và parse danh sách banner', async () => {
    const requests: InternalAxiosRequestConfig[] = []
    const service = createBannerService(createClient({ data: [banner], success: true }, requests))

    await expect(service.listBanners()).resolves.toEqual([banner])
    expect(requests[0]?.url).toBe('/api/v1/banners')
  })

  it('từ chối dữ liệu sai hợp đồng (thiếu imageUrl)', async () => {
    const { imageUrl: _imageUrl, ...broken } = banner
    const service = createBannerService(createClient({ data: [broken], success: true }))

    await expect(service.listBanners()).rejects.toBeDefined()
  })
})
