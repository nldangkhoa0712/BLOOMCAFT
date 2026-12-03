import axios, { type InternalAxiosRequestConfig } from 'axios'
import { describe, expect, it } from 'vitest'

import { createAdminOrderService } from '@/features/admin/api/adminOrderService'

const orderId = 'b75659a2-2a83-47a5-93ad-37ebfd2224cf'
const userId = 'c1c6d1e0-7b7f-4a3c-9f55-2b5cf3a1f009'

const summary = {
  createdAt: '2026-11-29T03:00:00.000Z',
  customerEmail: 'a@example.com',
  deliveryDate: '2026-12-01',
  id: orderId,
  itemCount: 2,
  needsRefund: false,
  orderNumber: 'BC-261129-7K3F',
  paymentMethod: 'COD',
  paymentStatus: 'UNPAID',
  recipientName: 'Nguyễn Văn A',
  recipientPhone: '0901234567',
  status: 'PENDING',
  totalAmount: '380000.00',
}

const detail = {
  canEditDelivery: true,
  createdAt: '2026-11-29T03:00:00.000Z',
  customer: { email: 'a@example.com', fullName: 'Nguyễn Văn A', id: userId },
  deliveryDate: '2026-12-01',
  deliveryDateRange: { max: '2026-12-31', min: '2026-11-30' },
  deliveryNote: null,
  discountAmount: '0.00',
  history: [
    {
      changedBy: { fullName: 'Nguyễn Văn A', id: userId },
      createdAt: '2026-11-29T03:00:00.000Z',
      fromStatus: null,
      reason: 'Khách đặt hàng',
      toStatus: 'PENDING',
    },
    { changedBy: null, createdAt: '2026-11-29T04:00:00.000Z', fromStatus: 'PENDING', reason: null, toStatus: 'CONFIRMED' },
  ],
  id: orderId,
  needsRefund: false,
  items: [
    {
      design: null,
      designId: null,
      image: null,
      ingredients: null,
      itemType: 'STANDARD',
      lineTotal: '350000.00',
      name: 'Bó hồng pastel',
      productId: '0e1c6d1e-7b7f-4a3c-9f55-2b5cf3a1f001',
      quantity: 1,
      unitPrice: '350000.00',
    },
  ],
  orderNumber: 'BC-261129-7K3F',
  paymentMethod: 'COD',
  paymentStatus: 'UNPAID',
  recipientName: 'Nguyễn Văn A',
  recipientPhone: '0901234567',
  shippingAddress: {
    addressLine: '12 Nguyễn Huệ',
    province: 'TP. Hồ Chí Minh',
    recipientName: 'Nguyễn Văn A',
    recipientPhone: '0901234567',
    ward: null,
  },
  shippingFee: '30000.00',
  status: 'PENDING',
  subtotal: '350000.00',
  totalAmount: '380000.00',
  transitions: { canCancel: true, next: 'CONFIRMED' },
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

describe('adminOrderService', () => {
  it('danh sách gửi bộ lọc và trả meta phân trang', async () => {
    const requests: InternalAxiosRequestConfig[] = []
    const meta = { hasNextPage: false, hasPreviousPage: false, limit: 20, page: 1, totalItems: 1, totalPages: 1 }
    const service = createAdminOrderService(createClient({ data: [summary], meta, success: true }, requests))

    const result = await service.list({ limit: 20, page: 1, paymentStatus: 'UNPAID', search: 'BC-26', status: 'PENDING' })

    expect(result).toEqual({ meta, orders: [summary] })
    expect(requests[0]?.url).toBe('/api/v1/admin/orders')
    expect(requests[0]?.params).toEqual({
      limit: 20,
      page: 1,
      paymentStatus: 'UNPAID',
      search: 'BC-26',
      status: 'PENDING',
    })
  })

  it('xem chi tiết và parse lịch sử có hoặc không có người đổi', async () => {
    const requests: InternalAxiosRequestConfig[] = []
    const service = createAdminOrderService(createClient({ data: detail, success: true }, requests))

    await expect(service.get(orderId)).resolves.toEqual(detail)
    expect(requests[0]?.url).toBe(`/api/v1/admin/orders/${orderId}`)
  })

  it('đổi trạng thái dùng PATCH và gửi lý do khi huỷ', async () => {
    const requests: InternalAxiosRequestConfig[] = []
    const service = createAdminOrderService(createClient({ data: detail, success: true }, requests))

    await service.updateStatus(orderId, { status: 'CONFIRMED' })
    await service.updateStatus(orderId, { reason: 'Hết hoa', status: 'CANCELLED' })

    expect(requests.map((request) => [request.method, request.url])).toEqual([
      ['patch', `/api/v1/admin/orders/${orderId}/status`],
      ['patch', `/api/v1/admin/orders/${orderId}/status`],
    ])
    expect(JSON.parse(String(requests[0]?.data))).toEqual({ status: 'CONFIRMED' })
    expect(JSON.parse(String(requests[1]?.data))).toEqual({ reason: 'Hết hoa', status: 'CANCELLED' })
  })

  it('sửa thông tin giao dùng PATCH /delivery và chỉ gửi phần được truyền', async () => {
    const requests: InternalAxiosRequestConfig[] = []
    const service = createAdminOrderService(createClient({ data: detail, success: true }, requests))

    await service.updateDelivery(orderId, { deliveryDate: '2026-12-06', reason: 'Khách đổi lịch' })

    expect(requests[0]?.method).toBe('patch')
    expect(requests[0]?.url).toBe(`/api/v1/admin/orders/${orderId}/delivery`)
    expect(JSON.parse(String(requests[0]?.data))).toEqual({ deliveryDate: '2026-12-06', reason: 'Khách đổi lịch' })
  })

  it('xác nhận hoàn tiền dùng POST /refund, gửi lý do nếu có và đọc cờ cần hoàn tiền', async () => {
    const requests: InternalAxiosRequestConfig[] = []
    const refunded = { ...detail, needsRefund: true, paymentStatus: 'PAID', status: 'CANCELLED' }
    const service = createAdminOrderService(createClient({ data: refunded, success: true }, requests))

    const order = await service.refund(orderId, { reason: 'Hoàn qua chuyển khoản' })

    expect(order.needsRefund).toBe(true)
    expect(requests[0]?.method).toBe('post')
    expect(requests[0]?.url).toBe(`/api/v1/admin/orders/${orderId}/refund`)
    expect(JSON.parse(String(requests[0]?.data))).toEqual({ reason: 'Hoàn qua chuyển khoản' })

    await service.refund(orderId, {})
    expect(JSON.parse(String(requests[1]?.data))).toEqual({})
  })

  it('đơn thiếu cờ needsRefund (API cũ) mặc định không cần hoàn tiền', async () => {
    const { needsRefund: _omitted, ...legacy } = detail
    const service = createAdminOrderService(createClient({ data: legacy, success: true }))

    await expect(service.get(orderId)).resolves.toMatchObject({ needsRefund: false })
  })

  it('chuyển lỗi ngày giao ngoài khoảng kèm khoảng hợp lệ', async () => {
    const service = createAdminOrderService(
      createClient(
        {
          error: {
            code: 'INVALID_DELIVERY_DATE',
            details: { maxDeliveryDate: '2026-12-31', minDeliveryDate: '2026-11-30' },
            message: 'Ngày giao phải từ ngày mai',
          },
          success: false,
        },
        [],
        422,
      ),
    )

    await expect(service.updateDelivery(orderId, { deliveryDate: '2026-11-01', reason: 'Thử' })).rejects.toMatchObject({
      code: 'INVALID_DELIVERY_DATE',
      details: { minDeliveryDate: '2026-11-30' },
      status: 422,
    })
  })

  it('từ chối chi tiết thiếu thông tin sửa giao', async () => {
    const { canEditDelivery: _unused, ...incomplete } = detail
    const service = createAdminOrderService(createClient({ data: incomplete, success: true }))

    await expect(service.get(orderId)).rejects.toBeDefined()
  })

  it('chuyển lỗi bước không hợp lệ thành AppApiError kèm details', async () => {
    const service = createAdminOrderService(
      createClient(
        {
          error: {
            code: 'INVALID_STATUS_TRANSITION',
            details: { canCancel: false, currentStatus: 'SHIPPING', next: 'COMPLETED' },
            message: 'Không thể chuyển đơn hàng sang trạng thái này',
          },
          success: false,
        },
        [],
        422,
      ),
    )

    await expect(service.updateStatus(orderId, { reason: 'x', status: 'CANCELLED' })).rejects.toMatchObject({
      code: 'INVALID_STATUS_TRANSITION',
      details: { currentStatus: 'SHIPPING' },
      status: 422,
    })
  })

  it('chuyển lỗi tồn kho lệch 409', async () => {
    const service = createAdminOrderService(
      createClient(
        { error: { code: 'INVENTORY_MISMATCH', details: { productId: 'p1' }, message: 'Tồn kho không khớp' }, success: false },
        [],
        409,
      ),
    )

    await expect(service.updateStatus(orderId, { status: 'SHIPPING' })).rejects.toMatchObject({
      code: 'INVENTORY_MISMATCH',
      status: 409,
    })
  })

  it('từ chối bước kế tiếp lạ trong dữ liệu', async () => {
    const broken = { ...detail, transitions: { canCancel: true, next: 'PENDING' } }
    const service = createAdminOrderService(createClient({ data: broken, success: true }))

    await expect(service.get(orderId)).rejects.toBeDefined()
  })
})
