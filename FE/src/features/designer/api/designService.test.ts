import axios, { type InternalAxiosRequestConfig } from 'axios'
import { describe, expect, it } from 'vitest'

import { DESIGN_GENERATION_TIMEOUT_MS, createDesignService } from '@/features/designer/api/designService'

const designId = 'b75659a2-2a83-47a5-93ad-37ebfd2224cf'
const versionId = '2e1c6d1e-7b7f-4a3c-9f55-2b5cf3a1f222'
const ingredientId = '7e1c6d1e-7b7f-4a3c-9f55-2b5cf3a1f777'

const detail = {
  budget: '500000.00',
  canRegenerate: true,
  createdAt: '2026-11-29T03:00:00.000Z',
  id: designId,
  occasion: null,
  originalPrompt: 'Bó hoa tặng mẹ tông hồng nhẹ nhàng',
  preferredColors: ['hồng'],
  recipientType: null,
  status: 'GENERATED',
  style: null,
  updatedAt: '2026-11-29T03:00:00.000Z',
  versions: [
    {
      canSelect: true,
      createdAt: '2026-11-29T03:00:00.000Z',
      estimatedPrice: '212000.00',
      explanation: 'Tông hồng nhẹ',
      id: versionId,
      items: [
        {
          active: true,
          availableQty: '50.000',
          code: 'HONG',
          color: 'hồng',
          enough: true,
          ingredientId,
          ingredientType: 'FLOWER',
          name: 'Hồng pastel',
          quantity: '10.000',
          unit: 'cành',
          unitCostSnapshot: '10000.00',
        },
      ],
      order: null,
      overBudget: false,
      previewUrl: null,
      recipeName: 'Bó hồng dịu dàng',
      status: 'PROPOSED',
      stockWarning: false,
      versionNumber: 1,
    },
  ],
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

describe('designService', () => {
  it('tạo thiết kế dùng timeout dài hơn mặc định vì BE gọi AI', async () => {
    const requests: InternalAxiosRequestConfig[] = []
    const service = createDesignService(createClient({ data: detail, success: true }, requests))

    await expect(service.create({ colors: ['hồng'], prompt: 'Bó hoa tặng mẹ tông hồng nhẹ nhàng' })).resolves.toEqual(
      detail,
    )

    expect(requests[0]?.method).toBe('post')
    expect(requests[0]?.url).toBe('/api/v1/designs')
    expect(requests[0]?.timeout).toBe(DESIGN_GENERATION_TIMEOUT_MS)
    expect(DESIGN_GENERATION_TIMEOUT_MS).toBeGreaterThan(45_000)
  })

  it('tạo lại và chọn phiên bản gọi đúng đường dẫn', async () => {
    const requests: InternalAxiosRequestConfig[] = []
    const service = createDesignService(createClient({ data: detail, success: true }, requests))

    await service.regenerate(designId)
    await service.selectVersion(designId, versionId)

    expect(requests[0]?.url).toBe(`/api/v1/designs/${designId}/regenerate`)
    expect(requests[0]?.timeout).toBe(DESIGN_GENERATION_TIMEOUT_MS)
    expect(requests[1]?.url).toBe(`/api/v1/designs/${designId}/versions/${versionId}/select`)
  })

  it('danh sách gửi page, limit và trả meta phân trang', async () => {
    const requests: InternalAxiosRequestConfig[] = []
    const summary = {
      budget: null,
      createdAt: detail.createdAt,
      id: designId,
      occasion: null,
      originalPrompt: detail.originalPrompt,
      selectedPrice: null,
      status: 'DRAFT',
      versionCount: 0,
    }
    const meta = { hasNextPage: false, hasPreviousPage: false, limit: 10, page: 1, totalItems: 1, totalPages: 1 }
    const service = createDesignService(createClient({ data: [summary], meta, success: true }, requests))

    await expect(service.list(2)).resolves.toEqual({ designs: [summary], meta })
    expect(requests[0]?.params).toEqual({ limit: 10, page: 2 })
  })

  it('chuẩn hoá lỗi API, giữ mã lỗi và details', async () => {
    const failure = {
      error: { code: 'NO_VALID_PROPOSAL', details: { designId }, message: 'Chưa tạo được phương án' },
      success: false,
    }
    const service = createDesignService(createClient(failure, [], 422))

    await expect(service.regenerate(designId)).rejects.toMatchObject({
      code: 'NO_VALID_PROPOSAL',
      details: { designId },
      status: 422,
    })
  })
})
