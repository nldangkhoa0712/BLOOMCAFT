import axios, { type InternalAxiosRequestConfig } from 'axios'
import { describe, expect, it } from 'vitest'

import { createCartService } from '@/features/cart/api/cartService'

const productId = 'b75659a2-2a83-47a5-93ad-37ebfd2224cf'

const cart = {
  hasIssues: false,
  itemCount: 2,
  items: [
    {
      availableQuantity: 7,
      image: null,
      lineTotal: '700000.00',
      maxQuantity: 7,
      name: 'Bó hồng pastel',
      price: '350000.00',
      productId,
      quantity: 2,
      slug: 'bo-hong-pastel',
      status: 'OK',
    },
  ],
  subtotal: '700000.00',
}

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

describe('cartService', () => {
  it('GET /api/v1/cart và parse giỏ hàng', async () => {
    const requests: InternalAxiosRequestConfig[] = []
    const service = createCartService(createClient({ data: cart, success: true }, requests))

    await expect(service.getCart()).resolves.toEqual(cart)
    expect(requests[0]?.method).toBe('get')
    expect(requests[0]?.url).toBe('/api/v1/cart')
  })

  it('thêm sản phẩm gửi productId và quantity', async () => {
    const requests: InternalAxiosRequestConfig[] = []
    const service = createCartService(createClient({ data: cart, success: true }, requests))

    await service.addItem(productId, 2)

    expect(requests[0]?.method).toBe('post')
    expect(requests[0]?.url).toBe('/api/v1/cart/items')
    expect(JSON.parse(String(requests[0]?.data))).toEqual({ productId, quantity: 2 })
  })

  it('đổi số lượng dùng PATCH và xóa dòng dùng DELETE theo productId', async () => {
    const requests: InternalAxiosRequestConfig[] = []
    const service = createCartService(createClient({ data: cart, success: true }, requests))

    await service.setQuantity(productId, 3)
    await service.removeItem(productId)
    await service.clear()

    expect(requests.map((item) => [item.method, item.url])).toEqual([
      ['patch', `/api/v1/cart/items/${productId}`],
      ['delete', `/api/v1/cart/items/${productId}`],
      ['delete', '/api/v1/cart'],
    ])
  })

  it('chuyển lỗi vượt tồn kho thành AppApiError kèm details', async () => {
    const service = createCartService(
      createClient(
        {
          error: {
            code: 'QUANTITY_EXCEEDS_LIMIT',
            details: { maxQuantity: 4 },
            message: 'Chỉ có thể đặt tối đa 4 sản phẩm này',
          },
          success: false,
        },
        [],
        422,
      ),
    )

    await expect(service.addItem(productId, 9)).rejects.toMatchObject({
      code: 'QUANTITY_EXCEEDS_LIMIT',
      details: { maxQuantity: 4 },
      status: 422,
    })
  })

  it('từ chối dữ liệu sai hợp đồng (trạng thái dòng lạ)', async () => {
    const broken = { ...cart, items: [{ ...cart.items[0], status: 'LA' }] }
    const service = createCartService(createClient({ data: broken, success: true }))

    await expect(service.getCart()).rejects.toBeDefined()
  })
})
