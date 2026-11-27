import axios, { type InternalAxiosRequestConfig } from 'axios'
import { describe, expect, it } from 'vitest'

import { createCatalogService } from '@/features/catalog/api/catalogService'

const productId = 'b75659a2-2a83-47a5-93ad-37ebfd2224cf'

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

describe('catalogService', () => {
  it('parse danh sách sản phẩm cùng pagination meta và gửi query', async () => {
    const requests: InternalAxiosRequestConfig[] = []
    const service = createCatalogService(
      createClient(
        {
          data: [
            {
              availableQuantity: 7,
              description: null,
              id: productId,
              name: 'Bó hồng',
              price: '350000.00',
              primaryImage: null,
              slug: 'bo-hong',
            },
          ],
          meta: {
            hasNextPage: false,
            hasPreviousPage: false,
            limit: 12,
            page: 1,
            totalItems: 1,
            totalPages: 1,
          },
          success: true,
        },
        requests,
      ),
    )

    const result = await service.listProducts({ limit: 12, sort: 'price_asc' })

    expect(requests[0]?.url).toBe('/api/v1/catalog/products')
    expect(requests[0]?.params).toEqual({ limit: 12, sort: 'price_asc' })
    expect(result.products[0]?.price).toBe('350000.00')
    expect(result.products[0]?.availableQuantity).toBe(7)
    expect(result.meta.totalItems).toBe(1)
  })

  it('chuyển lỗi PRODUCT_NOT_FOUND thành AppApiError', async () => {
    const service = createCatalogService(
      createClient(
        {
          error: { code: 'PRODUCT_NOT_FOUND', message: 'Không tìm thấy sản phẩm' },
          success: false,
        },
        [],
        404,
      ),
    )

    await expect(service.getProduct('khong-ton-tai')).rejects.toMatchObject({
      code: 'PRODUCT_NOT_FOUND',
      status: 404,
    })
  })

  it('encode slug khi lấy chi tiết sản phẩm', async () => {
    const requests: InternalAxiosRequestConfig[] = []
    const service = createCatalogService(
      createClient(
        {
          data: {
            availableQuantity: 0,
            categories: [],
            description: null,
            id: productId,
            images: [],
            name: 'A',
            price: '1.00',
            slug: 'a b',
          },
          success: true,
        },
        requests,
      ),
    )

    await service.getProduct('a b')

    expect(requests[0]?.url).toBe('/api/v1/catalog/products/a%20b')
  })
})
