import axios, { type InternalAxiosRequestConfig } from 'axios'
import { describe, expect, it } from 'vitest'

import { createAdminUserService } from '@/features/admin/api/adminUserService'

const userId = 'c1c6d1e0-7b7f-4a3c-9f55-2b5cf3a1f009'

const summary = {
  createdAt: '2026-11-20T03:00:00.000Z',
  email: 'khach@example.com',
  fullName: 'Nguyễn Văn A',
  id: userId,
  lastLoginAt: null,
  orderCount: 3,
  phone: '0901234567',
  roles: ['CUSTOMER'],
  status: 'ACTIVE',
}

const detail = {
  ...summary,
  actions: { canLock: true, canUnlock: false },
  addresses: [
    {
      addressLine: '12 Nguyễn Huệ',
      id: 'a1',
      isDefault: true,
      label: 'Nhà',
      province: 'TP. Hồ Chí Minh',
      recipientName: 'Nguyễn Văn A',
      recipientPhone: '0901234567',
      ward: null,
    },
  ],
  isSelf: false,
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

describe('adminUserService', () => {
  it('danh sách gửi bộ lọc và trả meta', async () => {
    const requests: InternalAxiosRequestConfig[] = []
    const service = createAdminUserService(createClient({ data: [summary], meta, success: true }, requests))

    const result = await service.list({ limit: 20, page: 2, search: 'an', status: 'BLOCKED' })

    expect(result).toEqual({ meta, users: [summary] })
    expect(requests[0]?.url).toBe('/api/v1/admin/users')
    expect(requests[0]?.params).toEqual({ limit: 20, page: 2, search: 'an', status: 'BLOCKED' })
  })

  it('xem chi tiết kèm địa chỉ, thao tác cho phép và cờ tự khóa', async () => {
    const requests: InternalAxiosRequestConfig[] = []
    const service = createAdminUserService(createClient({ data: detail, success: true }, requests))

    await expect(service.get(userId)).resolves.toEqual(detail)
    expect(requests[0]?.url).toBe(`/api/v1/admin/users/${userId}`)
  })

  it('sửa vai trò dùng PUT và chỉ gửi tập vai trò cấp thêm', async () => {
    const requests: InternalAxiosRequestConfig[] = []
    const service = createAdminUserService(createClient({ data: detail, success: true }, requests))

    await service.updateRoles(userId, ['FLORIST'])

    expect(requests[0]?.method).toBe('put')
    expect(requests[0]?.url).toBe(`/api/v1/admin/users/${userId}/roles`)
    expect(JSON.parse(String(requests[0]?.data))).toEqual({ roles: ['FLORIST'] })
  })

  it('khóa và mở khóa dùng POST đúng đường dẫn', async () => {
    const requests: InternalAxiosRequestConfig[] = []
    const service = createAdminUserService(createClient({ data: detail, success: true }, requests))

    await service.lock(userId)
    await service.unlock(userId)

    expect(requests.map((request) => [request.method, request.url])).toEqual([
      ['post', `/api/v1/admin/users/${userId}/lock`],
      ['post', `/api/v1/admin/users/${userId}/unlock`],
    ])
  })

  it('chuyển lỗi tự khóa thành AppApiError', async () => {
    const service = createAdminUserService(
      createClient(
        { error: { code: 'CANNOT_LOCK_SELF', message: 'Bạn không thể tự khóa' }, success: false },
        [],
        422,
      ),
    )

    await expect(service.lock(userId)).rejects.toMatchObject({ code: 'CANNOT_LOCK_SELF', status: 422 })
  })

  it('từ chối dữ liệu thiếu thao tác hoặc trạng thái lạ', async () => {
    const noActions = createAdminUserService(createClient({ data: { ...summary, addresses: [], isSelf: false }, success: true }))
    await expect(noActions.get(userId)).rejects.toBeDefined()

    const badStatus = createAdminUserService(createClient({ data: { ...detail, status: 'LA' }, success: true }))
    await expect(badStatus.get(userId)).rejects.toBeDefined()
  })
})
