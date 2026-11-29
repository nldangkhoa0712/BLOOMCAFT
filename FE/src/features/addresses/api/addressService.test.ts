import axios, { type InternalAxiosRequestConfig } from 'axios'
import { describe, expect, it } from 'vitest'

import { createAddressService } from '@/features/addresses/api/addressService'

const addressId = 'b75659a2-2a83-47a5-93ad-37ebfd2224cf'

const address = {
  addressLine: '12 Nguyễn Huệ',
  id: addressId,
  isDefault: true,
  label: 'Nhà',
  province: 'TP. Hồ Chí Minh',
  recipientName: 'Nguyễn Văn A',
  recipientPhone: '0901234567',
  ward: null,
}

const input = {
  addressLine: '12 Nguyễn Huệ',
  label: 'Nhà',
  province: 'TP. Hồ Chí Minh',
  recipientName: 'Nguyễn Văn A',
  recipientPhone: '0901234567',
  ward: null,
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

describe('addressService', () => {
  it('GET /api/v1/addresses và parse danh sách', async () => {
    const requests: InternalAxiosRequestConfig[] = []
    const service = createAddressService(createClient({ data: [address], success: true }, requests))

    await expect(service.list()).resolves.toEqual([address])
    expect(requests[0]?.method).toBe('get')
    expect(requests[0]?.url).toBe('/api/v1/addresses')
  })

  it('thêm địa chỉ gửi kèm isDefault', async () => {
    const requests: InternalAxiosRequestConfig[] = []
    const service = createAddressService(createClient({ data: address, success: true }, requests))

    await service.create(input, true)

    expect(requests[0]?.method).toBe('post')
    expect(JSON.parse(String(requests[0]?.data))).toEqual({ ...input, isDefault: true })
  })

  it('sửa địa chỉ chỉ gửi isDefault khi đặt làm mặc định', async () => {
    const requests: InternalAxiosRequestConfig[] = []
    const service = createAddressService(createClient({ data: address, success: true }, requests))

    await service.update(addressId, input, false)
    await service.update(addressId, input, true)

    expect(requests[0]?.url).toBe(`/api/v1/addresses/${addressId}`)
    expect(JSON.parse(String(requests[0]?.data))).not.toHaveProperty('isDefault')
    expect(JSON.parse(String(requests[1]?.data))).toMatchObject({ isDefault: true })
  })

  it('đặt mặc định dùng PUT và xóa dùng DELETE', async () => {
    const requests: InternalAxiosRequestConfig[] = []
    const service = createAddressService(createClient({ data: address, success: true }, requests))
    const deleteService = createAddressService(createClient({ data: null, success: true }, requests))

    await service.setDefault(addressId)
    await expect(deleteService.remove(addressId)).resolves.toBeUndefined()

    expect(requests.map((item) => [item.method, item.url])).toEqual([
      ['put', `/api/v1/addresses/${addressId}/default`],
      ['delete', `/api/v1/addresses/${addressId}`],
    ])
  })

  it('chuyển lỗi vượt giới hạn địa chỉ thành AppApiError', async () => {
    const service = createAddressService(
      createClient(
        {
          error: {
            code: 'ADDRESS_LIMIT_REACHED',
            details: { maxAddresses: 10 },
            message: 'Chỉ được lưu tối đa 10 địa chỉ',
          },
          success: false,
        },
        [],
        422,
      ),
    )

    await expect(service.create(input, false)).rejects.toMatchObject({
      code: 'ADDRESS_LIMIT_REACHED',
      status: 422,
    })
  })

  it('từ chối dữ liệu sai hợp đồng', async () => {
    const service = createAddressService(createClient({ data: [{ id: 'khong-phai-uuid' }], success: true }))

    await expect(service.list()).rejects.toBeDefined()
  })
})
