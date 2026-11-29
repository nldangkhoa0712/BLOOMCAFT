import axios, { type InternalAxiosRequestConfig } from 'axios'
import { describe, expect, it } from 'vitest'

import { createAdminStockService } from '@/features/admin/api/adminStockService'

const productId = '0e1c6d1e-7b7f-4a3c-9f55-2b5cf3a1f001'

const item = {
  availableQty: 7,
  image: null,
  name: 'Bó hồng pastel',
  onHandQty: 10,
  productId,
  reservedQty: 3,
  sku: 'BH-001',
  slug: 'bo-hong-pastel',
  status: 'ACTIVE',
}

const meta = { hasNextPage: false, hasPreviousPage: false, limit: 20, page: 1, totalItems: 1, totalPages: 1 }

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

describe('adminStockService', () => {
  it('danh sách gửi bộ lọc và trả meta', async () => {
    const requests: InternalAxiosRequestConfig[] = []
    const service = createAdminStockService(createClient({ data: [item], meta, success: true }, requests))

    const result = await service.list({ limit: 20, page: 1, search: 'hồng', stock: 'OUT' })

    expect(result).toEqual({ items: [item], meta })
    expect(requests[0]?.url).toBe('/api/v1/admin/inventory/products')
    expect(requests[0]?.params).toEqual({ limit: 20, page: 1, search: 'hồng', stock: 'OUT' })
  })

  it('xem chi tiết một sản phẩm', async () => {
    const requests: InternalAxiosRequestConfig[] = []
    const service = createAdminStockService(createClient({ data: item, success: true }, requests))

    await expect(service.get(productId)).resolves.toEqual(item)
    expect(requests[0]?.url).toBe(`/api/v1/admin/inventory/products/${productId}`)
  })

  it('nhập kho và kiểm kê dùng POST với đúng nội dung', async () => {
    const requests: InternalAxiosRequestConfig[] = []
    const service = createAdminStockService(createClient({ data: item, success: true }, requests))

    await service.receive(productId, { note: 'Lô mới', quantity: 5 })
    await service.adjust(productId, { newOnHandQty: 8, note: 'Kiểm kê' })

    expect(requests.map((request) => [request.method, request.url])).toEqual([
      ['post', `/api/v1/admin/inventory/products/${productId}/receive`],
      ['post', `/api/v1/admin/inventory/products/${productId}/adjust`],
    ])
    expect(JSON.parse(String(requests[0]?.data))).toEqual({ note: 'Lô mới', quantity: 5 })
    expect(JSON.parse(String(requests[1]?.data))).toEqual({ newOnHandQty: 8, note: 'Kiểm kê' })
  })

  it('sổ giao dịch gửi page, limit và parse số lượng có dấu', async () => {
    const requests: InternalAxiosRequestConfig[] = []
    const entry = {
      createdAt: '2026-11-29T05:00:00.000Z',
      createdByName: 'Admin',
      id: 't1',
      note: 'Xuất kho giao đơn BC-261129-7K3F',
      orderNumber: 'BC-261129-7K3F',
      quantityDelta: -2,
      referenceType: 'ORDER',
      transactionType: 'OUT',
    }
    const service = createAdminStockService(createClient({ data: [entry], meta, success: true }, requests))

    const result = await service.ledger(productId, 2)

    expect(result.entries[0]).toEqual(entry)
    expect(requests[0]?.url).toBe(`/api/v1/admin/inventory/products/${productId}/transactions`)
    expect(requests[0]?.params).toEqual({ limit: 20, page: 2 })
  })

  it('chuyển lỗi kiểm kê dưới phần giữ chỗ thành AppApiError', async () => {
    const service = createAdminStockService(
      createClient(
        {
          error: { code: 'STOCK_BELOW_RESERVED', details: { reservedQty: 3 }, message: 'Không được thấp hơn 3' },
          success: false,
        },
        [],
        422,
      ),
    )

    await expect(service.adjust(productId, { newOnHandQty: 1, note: 'x' })).rejects.toMatchObject({
      code: 'STOCK_BELOW_RESERVED',
      details: { reservedQty: 3 },
      status: 422,
    })
  })

  it('từ chối dữ liệu sai hợp đồng (tồn âm, loại giao dịch lạ)', async () => {
    const negative = createAdminStockService(createClient({ data: { ...item, onHandQty: -1 }, success: true }))
    await expect(negative.get(productId)).rejects.toBeDefined()

    const unknownType = createAdminStockService(
      createClient({
        data: [{ createdAt: 'x', createdByName: null, id: 't', note: null, orderNumber: null, quantityDelta: 1, referenceType: null, transactionType: 'LA' }],
        meta,
        success: true,
      }),
    )
    await expect(unknownType.ledger(productId, 1)).rejects.toBeDefined()
  })
})
