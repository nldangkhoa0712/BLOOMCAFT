import axios, { type InternalAxiosRequestConfig } from 'axios'
import { describe, expect, it } from 'vitest'

import { createAdminIngredientService } from '@/features/admin/api/adminIngredientService'

const ingredientId = '7e1c6d1e-7b7f-4a3c-9f55-2b5cf3a1f777'

const ingredient = {
  availableQty: '10.500',
  code: 'HONG-DO',
  color: 'Đỏ',
  createdAt: '2026-11-29T03:00:00.000Z',
  id: ingredientId,
  ingredientType: 'FLOWER',
  isActive: true,
  name: 'Hồng đỏ',
  onHandQty: '12.500',
  reservedQty: '2.000',
  unit: 'cành',
  unitCost: '12000.00',
  updatedAt: '2026-11-29T03:00:00.000Z',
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

describe('adminIngredientService', () => {
  it('danh sách gửi bộ lọc và trả meta', async () => {
    const requests: InternalAxiosRequestConfig[] = []
    const service = createAdminIngredientService(createClient({ data: [ingredient], meta, success: true }, requests))

    const result = await service.list({ limit: 20, page: 1, type: 'FLOWER' })

    expect(result).toEqual({ items: [ingredient], meta })
    expect(requests[0]?.url).toBe('/api/v1/admin/inventory/ingredients')
    expect(requests[0]?.params).toEqual({ limit: 20, page: 1, type: 'FLOWER' })
  })

  it('tạo nguyên liệu dùng POST', async () => {
    const requests: InternalAxiosRequestConfig[] = []
    const service = createAdminIngredientService(createClient({ data: ingredient, success: true }, requests))
    const payload = {
      code: 'HONG-DO',
      color: 'Đỏ',
      ingredientType: 'FLOWER' as const,
      isActive: true,
      name: 'Hồng đỏ',
      unit: 'cành',
      unitCost: 12000,
    }

    await expect(service.create(payload)).resolves.toEqual(ingredient)

    expect(requests[0]?.method).toBe('post')
    expect(JSON.parse(String(requests[0]?.data))).toEqual(payload)
  })

  it('sửa dùng PATCH và không gửi mã', async () => {
    const requests: InternalAxiosRequestConfig[] = []
    const service = createAdminIngredientService(createClient({ data: ingredient, success: true }, requests))

    await service.update(ingredientId, { isActive: false, unitCost: 15000 })

    expect(requests[0]?.method).toBe('patch')
    expect(requests[0]?.url).toBe(`/api/v1/admin/inventory/ingredients/${ingredientId}`)
    expect(JSON.parse(String(requests[0]?.data))).toEqual({ isActive: false, unitCost: 15000 })
  })

  it('nhập kho gửi số lượng thập phân và kiểm kê gửi lý do', async () => {
    const requests: InternalAxiosRequestConfig[] = []
    const service = createAdminIngredientService(createClient({ data: ingredient, success: true }, requests))

    await service.receive(ingredientId, { quantity: 2.5 })
    await service.adjust(ingredientId, { newOnHandQty: 10.25, note: 'Kiểm kê' })

    expect(requests.map((request) => request.url)).toEqual([
      `/api/v1/admin/inventory/ingredients/${ingredientId}/receive`,
      `/api/v1/admin/inventory/ingredients/${ingredientId}/adjust`,
    ])
    expect(JSON.parse(String(requests[0]?.data))).toEqual({ quantity: 2.5 })
    expect(JSON.parse(String(requests[1]?.data))).toEqual({ newOnHandQty: 10.25, note: 'Kiểm kê' })
  })

  it('sổ giao dịch giữ đơn giá tại thời điểm', async () => {
    const entry = {
      createdAt: '2026-11-29T04:00:00.000Z',
      createdByName: 'Admin',
      id: 't1',
      note: 'Lô mới',
      quantityDelta: '5.000',
      transactionType: 'IN',
      unitCostSnapshot: '12000.00',
    }
    const service = createAdminIngredientService(createClient({ data: [entry], meta, success: true }))

    const result = await service.ledger(ingredientId, 1)

    expect(result.entries[0]).toEqual(entry)
  })

  it('chuyển lỗi trùng mã thành AppApiError', async () => {
    const service = createAdminIngredientService(
      createClient(
        { error: { code: 'INGREDIENT_CODE_EXISTS', message: 'Mã nguyên liệu đã tồn tại' }, success: false },
        [],
        409,
      ),
    )

    await expect(
      service.create({
        code: 'HONG-DO',
        color: null,
        ingredientType: 'FLOWER',
        isActive: true,
        name: 'x',
        unit: 'cành',
        unitCost: 1,
      }),
    ).rejects.toMatchObject({ code: 'INGREDIENT_CODE_EXISTS', status: 409 })
  })

  it('từ chối loại nguyên liệu lạ trong dữ liệu', async () => {
    const service = createAdminIngredientService(
      createClient({ data: { ...ingredient, ingredientType: 'LA' }, success: true }),
    )

    await expect(service.get(ingredientId)).rejects.toBeDefined()
  })
})
