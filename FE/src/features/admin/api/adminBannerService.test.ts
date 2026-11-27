import axios, { type InternalAxiosRequestConfig } from 'axios'
import { describe, expect, it } from 'vitest'

import { createAdminBannerService } from '@/features/admin/api/adminBannerService'

const bannerId = 'b75659a2-2a83-47a5-93ad-37ebfd2224cf'

function createClient(data: unknown, requests: InternalAxiosRequestConfig[] = []) {
  return axios.create({
    adapter: async (config) => {
      requests.push(config)
      return { config, data, headers: {}, status: 200, statusText: 'OK' }
    },
  })
}

const adminBanner = {
  createdAt: '2026-01-01T00:00:00.000Z',
  id: bannerId,
  imageUrl: 'https://example.com/banner.jpg',
  isActive: true,
  sortOrder: 0,
  subtitle: null,
  title: 'Bó hoa tinh tế',
  updatedAt: '2026-01-01T00:00:00.000Z',
}

describe('adminBannerService', () => {
  it('gửi multipart gồm ảnh, tiêu đề, phụ đề và trạng thái khi tạo banner', async () => {
    const requests: InternalAxiosRequestConfig[] = []
    const service = createAdminBannerService(createClient({ data: adminBanner, success: true }, requests))
    const file = new File(['x'], 'banner.jpg', { type: 'image/jpeg' })

    await service.createBanner({ file, isActive: false, subtitle: 'Mùa hoa', title: 'Xin chào' })

    const request = requests[0]
    const body = request?.data as FormData
    expect(request?.method).toBe('post')
    expect(request?.url).toBe('/api/v1/admin/banners')
    expect(body.get('title')).toBe('Xin chào')
    expect(body.get('subtitle')).toBe('Mùa hoa')
    expect(body.get('isActive')).toBe('false')
    expect(body.get('image')).toBeInstanceOf(File)
  })

  it('không gửi subtitle khi để trống', async () => {
    const requests: InternalAxiosRequestConfig[] = []
    const service = createAdminBannerService(createClient({ data: adminBanner, success: true }, requests))
    const file = new File(['x'], 'banner.jpg', { type: 'image/jpeg' })

    await service.createBanner({ file, isActive: true, subtitle: '', title: 'Xin chào' })

    const body = requests[0]?.data as FormData
    expect(body.has('subtitle')).toBe(false)
  })

  it('PATCH banner theo id', async () => {
    const requests: InternalAxiosRequestConfig[] = []
    const service = createAdminBannerService(createClient({ data: adminBanner, success: true }, requests))

    await service.updateBanner(bannerId, { isActive: false })

    expect(requests[0]?.method).toBe('patch')
    expect(requests[0]?.url).toBe(`/api/v1/admin/banners/${bannerId}`)
  })

  it('PUT thứ tự banner kèm danh sách id', async () => {
    const requests: InternalAxiosRequestConfig[] = []
    const service = createAdminBannerService(createClient({ data: [adminBanner], success: true }, requests))

    await service.reorderBanners([bannerId])

    expect(requests[0]?.method).toBe('put')
    expect(requests[0]?.url).toBe('/api/v1/admin/banners/order')
    expect(JSON.parse(requests[0]?.data as string)).toEqual({ bannerIds: [bannerId] })
  })

  it('PUT ảnh mới của banner theo id', async () => {
    const requests: InternalAxiosRequestConfig[] = []
    const service = createAdminBannerService(createClient({ data: adminBanner, success: true }, requests))

    await service.replaceImage(bannerId, new File(['x'], 'b.jpg', { type: 'image/jpeg' }))

    expect(requests[0]?.url).toBe(`/api/v1/admin/banners/${bannerId}/image`)
    expect(requests[0]?.method).toBe('put')
  })

  it('DELETE banner theo id', async () => {
    const requests: InternalAxiosRequestConfig[] = []
    const service = createAdminBannerService(createClient({ success: true }, requests))

    await service.deleteBanner(bannerId)

    expect(requests[0]?.method).toBe('delete')
    expect(requests[0]?.url).toBe(`/api/v1/admin/banners/${bannerId}`)
  })
})
