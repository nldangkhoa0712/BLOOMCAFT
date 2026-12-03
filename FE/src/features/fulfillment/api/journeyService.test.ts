import axios, { type InternalAxiosRequestConfig } from 'axios'
import { describe, expect, it } from 'vitest'

import { createJourneyService } from '@/features/fulfillment/api/journeyService'

const journeyId = 'b75659a2-2a83-47a5-93ad-37ebfd2224cf'
const stepId = '1e1c6d1e-7b7f-4a3c-9f55-2b5cf3a1f001'

const detail = {
  completedAt: null,
  createdAt: '2026-11-29T03:00:00.000Z',
  currentStep: 'PREPARING',
  deliveryDate: '2026-12-01',
  deliveryNote: null,
  floristId: null,
  floristName: null,
  id: journeyId,
  itemName: 'Bó hồng pastel',
  itemType: 'CUSTOM',
  orderId: '2e1c6d1e-7b7f-4a3c-9f55-2b5cf3a1f222',
  orderNumber: 'BC-261129-7K3F',
  qualityChecks: [],
  recipe: null,
  recipientName: 'Nguyễn Văn A',
  startedAt: null,
  status: 'NOT_STARTED',
  steps: [
    { code: 'PREPARING', completedAt: null, id: stepId, note: null, photos: [], startedAt: null, status: 'PENDING', updatedByName: null },
  ],
  unitNumber: 1,
  updatedAt: '2026-11-29T03:00:00.000Z',
}

function createClient(data: unknown, requests: InternalAxiosRequestConfig[] = [], status = 200) {
  return axios.create({
    adapter: async (config) => {
      requests.push(config)
      if (status >= 400) {
        throw new axios.AxiosError('failed', 'ERR_BAD_REQUEST', config, null, { config, data, headers: {}, status, statusText: 'Error' })
      }
      return { config, data, headers: {}, status, statusText: 'OK' }
    },
  })
}

describe('journeyService', () => {
  it('admin và florist dùng hai đường dẫn khác nhau', async () => {
    const requests: InternalAxiosRequestConfig[] = []
    const client = createClient({ data: detail, success: true }, requests)

    await createJourneyService(client, 'admin').get(journeyId)
    await createJourneyService(client, 'florist').get(journeyId)

    expect(requests[0]?.url).toBe(`/api/v1/admin/journeys/${journeyId}`)
    expect(requests[1]?.url).toBe(`/api/v1/florist/journeys/${journeyId}`)
  })

  it('danh sách gửi bộ lọc và trả meta phân trang', async () => {
    const requests: InternalAxiosRequestConfig[] = []
    const summary = {
      createdAt: detail.createdAt,
      currentStep: 'PREPARING',
      deliveryDate: '2026-12-01',
      floristId: null,
      floristName: null,
      id: journeyId,
      itemName: 'Bó hồng pastel',
      itemType: 'CUSTOM',
      orderId: detail.orderId,
      orderNumber: 'BC-261129-7K3F',
      status: 'NOT_STARTED',
      steps: [{ code: 'PREPARING', status: 'PENDING' }],
      unitNumber: 1,
      updatedAt: detail.updatedAt,
    }
    const meta = { hasNextPage: false, hasPreviousPage: false, limit: 20, page: 1, totalItems: 1, totalPages: 1 }
    const service = createJourneyService(createClient({ data: [summary], meta, success: true }, requests), 'admin')

    await expect(service.list({ assigned: false, open: true, page: 2 })).resolves.toEqual({ journeys: [summary], meta })
    expect(requests[0]?.params).toEqual({ assigned: false, open: true, page: 2 })
  })

  it('bắt đầu, hoàn thành bước, QC và phân công gọi đúng đường dẫn và nội dung', async () => {
    const requests: InternalAxiosRequestConfig[] = []
    const service = createJourneyService(createClient({ data: detail, success: true }, requests), 'admin')

    await service.startStep(journeyId, 'PREPARING')
    await service.completeStep(journeyId, 'ARRANGING', 'Đã xong')
    await service.review(journeyId, { remarks: 'Lệch màu', result: 'REJECTED' })
    await service.assign(journeyId, { floristId: stepId })
    await service.unassign(journeyId)

    expect(requests.map((request) => request.url)).toEqual([
      `/api/v1/admin/journeys/${journeyId}/steps/PREPARING/start`,
      `/api/v1/admin/journeys/${journeyId}/steps/ARRANGING/complete`,
      `/api/v1/admin/journeys/${journeyId}/qc`,
      `/api/v1/admin/journeys/${journeyId}/assign`,
      `/api/v1/admin/journeys/${journeyId}/unassign`,
    ])
    expect(JSON.parse(String(requests[1]?.data))).toEqual({ note: 'Đã xong' })
    expect(JSON.parse(String(requests[2]?.data))).toEqual({ remarks: 'Lệch màu', result: 'REJECTED' })
  })

  it('tải ảnh gửi form-data có ảnh, chú thích và cờ công khai', async () => {
    const requests: InternalAxiosRequestConfig[] = []
    const service = createJourneyService(createClient({ data: detail, success: true }, requests), 'florist')
    const file = new File(['x'], 'anh.jpg', { type: 'image/jpeg' })

    await service.addPhoto(journeyId, 'ARRANGING', { caption: 'Đang cắm', file, isPublic: true })

    const body = requests[0]?.data as FormData
    expect(requests[0]?.url).toBe(`/api/v1/florist/journeys/${journeyId}/steps/ARRANGING/photos`)
    expect(body.get('caption')).toBe('Đang cắm')
    expect(body.get('isPublic')).toBe('true')
    expect((body.get('image') as File).name).toBe('anh.jpg')
  })

  it('xoá ảnh và đổi cờ công khai gọi đúng đường dẫn', async () => {
    const requests: InternalAxiosRequestConfig[] = []
    const service = createJourneyService(createClient({ data: detail, success: true }, requests), 'florist')
    const photoId = '33333333-3333-4333-8333-333333333333'

    await service.setPhotoPublic(journeyId, photoId, true)
    await service.deletePhoto(journeyId, photoId)

    expect(requests[0]?.method).toBe('patch')
    expect(requests[0]?.url).toBe(`/api/v1/florist/journeys/${journeyId}/photos/${photoId}`)
    expect(JSON.parse(String(requests[0]?.data))).toEqual({ isPublic: true })
    expect(requests[1]?.method).toBe('delete')
    expect(requests[1]?.url).toBe(`/api/v1/florist/journeys/${journeyId}/photos/${photoId}`)
  })

  it('đọc công thức, nguyên liệu và hướng dẫn của bó hoa thiết kế AI', async () => {
    const recipe = {
      ingredients: [{ code: 'HONG', ingredientId: null, name: 'Hồng pastel', quantity: '10.000', unit: 'cành' }],
      instructions: 'Cắm tầng thấp, giấy kraft ngoài cùng.',
      name: 'Bó hồng pastel',
    }
    const service = createJourneyService(
      createClient({ data: { ...detail, deliveryNote: 'Giao trước 9h', recipe }, success: true }),
      'florist',
    )

    await expect(service.get(journeyId)).resolves.toMatchObject({ deliveryNote: 'Giao trước 9h', itemType: 'CUSTOM', recipe })
  })

  it('lịch sử phân công gọi đường dẫn admin và đọc các lần phân công', async () => {
    const requests: InternalAxiosRequestConfig[] = []
    const entry = {
      assignedAt: '2026-11-29T03:00:00.000Z',
      assignedById: stepId,
      assignedByName: 'Admin',
      floristId: stepId,
      floristName: 'Florist A',
      id: journeyId,
      note: null,
      unassignedAt: null,
    }
    const service = createJourneyService(createClient({ data: [entry], success: true }, requests), 'admin')

    await expect(service.assignments(journeyId)).resolves.toEqual([entry])
    expect(requests[0]?.url).toBe(`/api/v1/admin/journeys/${journeyId}/assignments`)
  })

  it('giữ mã lỗi khi bước không hợp lệ', async () => {
    const failure = { error: { code: 'INVALID_STEP_TRANSITION', details: { reason: 'STEP_NOT_COMPLETABLE' }, message: 'Bước này không thể hoàn thành' }, success: false }
    const service = createJourneyService(createClient(failure, [], 409), 'florist')

    await expect(service.completeStep(journeyId, 'PREPARING')).rejects.toMatchObject({ code: 'INVALID_STEP_TRANSITION', status: 409 })
  })

  it('từ chối phản hồi sai cấu trúc', async () => {
    const service = createJourneyService(createClient({ data: { id: 'x' }, success: true }), 'admin')

    await expect(service.get(journeyId)).rejects.toBeDefined()
  })
})
