import axios, { type InternalAxiosRequestConfig } from 'axios'
import { describe, expect, it } from 'vitest'

import { createAdminRecipeService } from '@/features/admin/api/adminRecipeService'

const recipeId = '9e1c6d1e-7b7f-4a3c-9f55-2b5cf3a1f999'
const ingredientId = '7e1c6d1e-7b7f-4a3c-9f55-2b5cf3a1f777'
const productId = '0e1c6d1e-7b7f-4a3c-9f55-2b5cf3a1f001'

const base = {
  createdAt: '2026-11-29T03:00:00.000Z',
  id: recipeId,
  isFeasible: true,
  laborCost: '50000.00',
  materialCost: '120000.00',
  name: 'Bó hồng pastel',
  recipeCode: 'BH-HONG-PASTEL',
  recipeSource: 'STANDARD',
  sellingPrice: '350000.00',
}

const summary = { ...base, itemCount: 1, productCount: 1 }

const detail = {
  ...base,
  editable: true,
  feasibleNow: true,
  items: [
    {
      active: true,
      availableQty: '25.000',
      code: 'HONG-DO',
      currentUnitCost: '12000.00',
      enough: true,
      ingredientId,
      ingredientType: 'FLOWER',
      isSubstitution: false,
      name: 'Hồng đỏ',
      quantity: '10.000',
      unit: 'cành',
      unitCostSnapshot: '12000.00',
    },
  ],
  products: [{ isDefault: true, name: 'Bó hồng pastel', productId, sku: 'BH-001', status: 'ACTIVE' }],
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

describe('adminRecipeService', () => {
  it('danh sách gửi bộ lọc và trả meta', async () => {
    const requests: InternalAxiosRequestConfig[] = []
    const service = createAdminRecipeService(createClient({ data: [summary], meta, success: true }, requests))

    const result = await service.list({ limit: 20, page: 1, source: 'STANDARD' })

    expect(result).toEqual({ meta, recipes: [summary] })
    expect(requests[0]?.url).toBe('/api/v1/admin/recipes')
    expect(requests[0]?.params).toEqual({ limit: 20, page: 1, source: 'STANDARD' })
  })

  it('xem chi tiết kèm nguyên liệu và sản phẩm', async () => {
    const requests: InternalAxiosRequestConfig[] = []
    const service = createAdminRecipeService(createClient({ data: detail, success: true }, requests))

    await expect(service.get(recipeId)).resolves.toEqual(detail)
    expect(requests[0]?.url).toBe(`/api/v1/admin/recipes/${recipeId}`)
  })

  it('tạo công thức gửi nguyên liệu mà không gửi chi phí nguyên liệu', async () => {
    const requests: InternalAxiosRequestConfig[] = []
    const service = createAdminRecipeService(createClient({ data: detail, success: true }, requests))
    const payload = {
      items: [{ ingredientId, isSubstitution: false, quantity: 10 }],
      laborCost: 50000,
      name: 'Bó hồng pastel',
      recipeCode: 'BH-HONG-PASTEL',
      sellingPrice: 350000,
    }

    await service.create(payload)

    const body = JSON.parse(String(requests[0]?.data))
    expect(requests[0]?.method).toBe('post')
    expect(body).toEqual(payload)
    expect(body).not.toHaveProperty('materialCost')
  })

  it('sửa dùng PATCH, xóa dùng DELETE, gắn sản phẩm dùng PUT', async () => {
    const requests: InternalAxiosRequestConfig[] = []
    const service = createAdminRecipeService(createClient({ data: detail, success: true }, requests))
    const removeService = createAdminRecipeService(createClient({ success: true }, requests))

    await service.update(recipeId, { name: 'Tên mới' })
    await expect(removeService.remove(recipeId)).resolves.toBeUndefined()
    await service.setProducts(recipeId, { products: [{ isDefault: true, productId }] })

    expect(requests.map((request) => [request.method, request.url])).toEqual([
      ['patch', `/api/v1/admin/recipes/${recipeId}`],
      ['delete', `/api/v1/admin/recipes/${recipeId}`],
      ['put', `/api/v1/admin/recipes/${recipeId}/products`],
    ])
    expect(JSON.parse(String(requests[2]?.data))).toEqual({ products: [{ isDefault: true, productId }] })
  })

  it('chuyển lỗi công thức đang dùng thành AppApiError kèm details', async () => {
    const service = createAdminRecipeService(
      createClient(
        { error: { code: 'RECIPE_IN_USE', details: { productCount: 2 }, message: 'Đang dùng cho 2 sản phẩm' }, success: false },
        [],
        409,
      ),
    )

    await expect(service.remove(recipeId)).rejects.toMatchObject({
      code: 'RECIPE_IN_USE',
      details: { productCount: 2 },
      status: 409,
    })
  })

  it('từ chối nguồn công thức hoặc loại nguyên liệu lạ', async () => {
    const badSource = createAdminRecipeService(createClient({ data: { ...detail, recipeSource: 'LA' }, success: true }))
    await expect(badSource.get(recipeId)).rejects.toBeDefined()

    const badType = createAdminRecipeService(
      createClient({
        data: { ...detail, items: [{ ...detail.items[0], ingredientType: 'LA' }] },
        success: true,
      }),
    )
    await expect(badType.get(recipeId)).rejects.toBeDefined()
  })
})
