import axios, { type InternalAxiosRequestConfig } from 'axios'
import { describe, expect, it } from 'vitest'

import { createAdminCatalogService } from '@/features/admin/api/adminCatalogService'

const productId = 'b75659a2-2a83-47a5-93ad-37ebfd2224cf'
const imageId = '0e1c6d1e-7b7f-4a3c-9f55-2b5cf3a1d002'

function createClient(data: unknown, requests: InternalAxiosRequestConfig[] = [], status = 200) {
  return axios.create({
    adapter: async (config) => {
      requests.push(config)
      if (status >= 400) {
        throw new axios.AxiosError('failed', 'ERR_BAD_REQUEST', config, null, {
          config,
          data,
          headers: {},
          status,
          statusText: 'Error',
        })
      }
      return { config, data, headers: {}, status, statusText: 'OK' }
    },
  })
}

const image = {
  altText: null,
  id: imageId,
  isPrimary: true,
  secureUrl: 'https://example.com/a.jpg',
  sortOrder: 0,
}

const detail = {
  categoryIds: [],
  createdAt: '2026-01-01T00:00:00.000Z',
  description: null,
  id: productId,
  images: [image],
  name: 'Bó hồng',
  price: '350000.00',
  sku: 'HOA-1',
  slug: 'bo-hong',
  status: 'ACTIVE',
  updatedAt: '2026-01-01T00:00:00.000Z',
}

describe('adminCatalogService', () => {
  it('gửi query và parse danh sách sản phẩm admin kèm meta', async () => {
    const requests: InternalAxiosRequestConfig[] = []
    const { images: _images, categoryIds: _ids, ...summary } = detail
    const service = createAdminCatalogService(
      createClient(
        {
          data: [{ ...summary, primaryImage: null }],
          meta: {
            hasNextPage: false,
            hasPreviousPage: false,
            limit: 20,
            page: 1,
            totalItems: 1,
            totalPages: 1,
          },
          success: true,
        },
        requests,
      ),
    )

    const result = await service.listProducts({ search: 'hồng', status: 'ACTIVE' })

    expect(requests[0]?.url).toBe('/api/v1/admin/products')
    expect(requests[0]?.params).toEqual({ search: 'hồng', status: 'ACTIVE' })
    expect(result.products[0]?.sku).toBe('HOA-1')
    expect(result.meta.totalItems).toBe(1)
  })

  it('gửi payload tạo sản phẩm bằng POST', async () => {
    const requests: InternalAxiosRequestConfig[] = []
    const service = createAdminCatalogService(createClient({ data: detail, success: true }, requests))

    await service.createProduct({
      categoryIds: [],
      description: null,
      name: 'Bó hồng',
      price: 350000,
      sku: 'HOA-1',
      slug: 'bo-hong',
      status: 'ACTIVE',
    })

    expect(requests[0]?.method).toBe('post')
    expect(JSON.parse(String(requests[0]?.data))).toMatchObject({ price: 350000, sku: 'HOA-1' })
  })

  it('upload ảnh bằng FormData với field "image"', async () => {
    const requests: InternalAxiosRequestConfig[] = []
    const service = createAdminCatalogService(createClient({ data: image, success: true }, requests))
    const file = new File(['x'], 'a.jpg', { type: 'image/jpeg' })

    const result = await service.uploadImage(productId, file, 'Ảnh hoa')

    expect(requests[0]?.url).toBe(`/api/v1/admin/products/${productId}/images`)
    const body = requests[0]?.data as FormData
    expect(body).toBeInstanceOf(FormData)
    expect(body.get('image')).toBeInstanceOf(File)
    expect(body.get('altText')).toBe('Ảnh hoa')
    expect(result.isPrimary).toBe(true)
  })

  it('đổi ảnh chính bằng PATCH và sắp xếp bằng PUT /order', async () => {
    const requests: InternalAxiosRequestConfig[] = []
    const service = createAdminCatalogService(createClient({ data: [image], success: true }, requests))

    await service.updateImage(productId, imageId, { isPrimary: true })
    await service.reorderImages(productId, [imageId])

    expect(requests[0]?.method).toBe('patch')
    expect(JSON.parse(String(requests[0]?.data))).toEqual({ isPrimary: true })
    expect(requests[1]?.method).toBe('put')
    expect(requests[1]?.url).toBe(`/api/v1/admin/products/${productId}/images/order`)
  })

  it('chuyển lỗi SKU trùng thành AppApiError có code và status', async () => {
    const service = createAdminCatalogService(
      createClient(
        { error: { code: 'PRODUCT_SKU_EXISTS', message: 'SKU đã tồn tại' }, success: false },
        [],
        409,
      ),
    )

    await expect(
      service.createProduct({
        categoryIds: [],
        description: null,
        name: 'A',
        price: 1,
        sku: 'A',
        slug: 'a',
        status: 'DRAFT',
      }),
    ).rejects.toMatchObject({ code: 'PRODUCT_SKU_EXISTS', status: 409 })
  })

  it('xóa ảnh bằng DELETE và chấp nhận phản hồi { success: true }', async () => {
    const requests: InternalAxiosRequestConfig[] = []
    const service = createAdminCatalogService(createClient({ success: true }, requests))

    await expect(service.deleteImage(productId, imageId)).resolves.toBeUndefined()
    expect(requests[0]?.method).toBe('delete')
  })
})
