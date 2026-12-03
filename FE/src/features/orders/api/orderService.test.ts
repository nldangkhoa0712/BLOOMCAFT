import axios, { type InternalAxiosRequestConfig } from 'axios'
import { describe, expect, it } from 'vitest'

import { createOrderService, parseStockIssues } from '@/features/orders/api/orderService'

const orderId = 'b75659a2-2a83-47a5-93ad-37ebfd2224cf'
const productId = '0e1c6d1e-7b7f-4a3c-9f55-2b5cf3a1f001'

const item = {
  design: null,
  designId: null,
  image: null,
  ingredients: null,
  itemType: 'STANDARD',
  lineTotal: '350000.00',
  name: 'Bó hồng pastel',
  productId,
  quantity: 1,
  unitPrice: '350000.00',
}

const detail = {
  canCancel: true,
  createdAt: '2026-11-29T03:00:00.000Z',
  deliveryDate: '2026-12-01',
  deliveryNote: null,
  discountAmount: '0.00',
  history: [{ createdAt: '2026-11-29T03:00:00.000Z', fromStatus: null, reason: 'Khách đặt hàng', toStatus: 'PENDING' }],
  id: orderId,
  items: [item],
  journeys: [],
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
}

const quote = {
  cart: {
    hasIssues: false,
    itemCount: 1,
    items: [
      {
        availableQuantity: 7,
        image: null,
        lineTotal: '350000.00',
        maxQuantity: 7,
        name: 'Bó hồng pastel',
        price: '350000.00',
        productId,
        quantity: 1,
        slug: 'bo-hong-pastel',
        status: 'OK',
      },
    ],
    subtotal: '350000.00',
  },
  discountAmount: '0.00',
  freeShippingThreshold: '500000.00',
  maxDeliveryDate: '2026-12-29',
  minDeliveryDate: '2026-11-30',
  shippingFee: '30000.00',
  subtotal: '350000.00',
  totalAmount: '380000.00',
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

describe('orderService', () => {
  it('lấy báo giá checkout', async () => {
    const requests: InternalAxiosRequestConfig[] = []
    const service = createOrderService(createClient({ data: quote, success: true }, requests))

    await expect(service.getQuote()).resolves.toEqual(quote)
    expect(requests[0]?.url).toBe('/api/v1/orders/quote')
  })

  it('đặt hàng gửi COD và không gửi giá hay phí ship', async () => {
    const requests: InternalAxiosRequestConfig[] = []
    const service = createOrderService(createClient({ data: detail, success: true }, requests))

    await expect(
      service.create({ addressId: 'a', deliveryDate: '2026-12-01', paymentMethod: 'COD', saveAddress: false }),
    ).resolves.toMatchObject({ ...detail, payment: null })

    const body = JSON.parse(String(requests[0]?.data))
    expect(requests[0]?.method).toBe('post')
    expect(requests[0]?.url).toBe('/api/v1/orders')
    expect(body).toEqual({ addressId: 'a', deliveryDate: '2026-12-01', paymentMethod: 'COD', saveAddress: false })
    expect(body).not.toHaveProperty('totalAmount')
    expect(body).not.toHaveProperty('shippingFee')
  })

  it('dòng đơn cũ không có thông tin thiết kế vẫn đọc được với giá trị mặc định', async () => {
    const service = createOrderService(createClient({ data: detail, success: true }))

    const order = await service.get(orderId)

    expect(order.items[0]).toMatchObject({ designId: null, ingredients: null, itemType: 'STANDARD' })
  })

  it('đọc hành trình hoa của đơn, mặc định rỗng với đơn cũ', async () => {
    const old = createOrderService(createClient({ data: detail, success: true }))
    expect((await old.get(orderId)).journeys).toEqual([])

    const journey = {
      id: 'c75659a2-2a83-47a5-93ad-37ebfd2224cf',
      itemName: 'Bó hồng pastel',
      status: 'IN_PROGRESS',
      steps: [
        { code: 'PREPARING', completedAt: '2026-11-29T04:00:00.000Z', photos: [{ caption: 'Hoa tươi', secureUrl: 'https://example.com/a.jpg' }], status: 'COMPLETED' },
        { code: 'ARRANGING', completedAt: null, photos: [], status: 'IN_PROGRESS' },
      ],
      unitNumber: 1,
    }
    const withJourney = createOrderService(createClient({ data: { ...detail, journeys: [journey] }, success: true }))
    expect((await withJourney.get(orderId)).journeys).toEqual([journey])
  })

  it('đặt mua thiết kế gửi designId, versionId và không gửi giá', async () => {
    const requests: InternalAxiosRequestConfig[] = []
    const designId = 'a75659a2-2a83-47a5-93ad-37ebfd2224cf'
    const versionId = '2e1c6d1e-7b7f-4a3c-9f55-2b5cf3a1f222'
    const custom = {
      ...detail,
      items: [{ ...item, designId, ingredients: [{ name: 'Hồng', quantity: '10.000', unit: 'cành' }], itemType: 'CUSTOM', productId: null }],
    }
    const service = createOrderService(createClient({ data: custom, success: true }, requests))

    const order = await service.createFromDesign({
      addressId: 'a',
      deliveryDate: '2026-12-01',
      designId,
      paymentMethod: 'COD',
      saveAddress: false,
      versionId,
    })

    const body = JSON.parse(String(requests[0]?.data))
    expect(requests[0]?.url).toBe('/api/v1/orders/from-design')
    expect(body).toEqual({
      addressId: 'a',
      deliveryDate: '2026-12-01',
      designId,
      paymentMethod: 'COD',
      saveAddress: false,
      versionId,
    })
    expect(order.items[0]).toMatchObject({ designId, itemType: 'CUSTOM' })
  })

  it('lấy báo giá đặt mua thiết kế theo designId và versionId', async () => {
    const requests: InternalAxiosRequestConfig[] = []
    const designId = 'a75659a2-2a83-47a5-93ad-37ebfd2224cf'
    const versionId = '2e1c6d1e-7b7f-4a3c-9f55-2b5cf3a1f222'
    const designQuote = {
      designId,
      discountAmount: '0.00',
      freeShippingThreshold: '500000.00',
      hasIssues: false,
      ingredients: [{ name: 'Hồng', quantity: '10.000', unit: 'cành' }],
      issues: [],
      maxDeliveryDate: '2026-12-29',
      minDeliveryDate: '2026-11-30',
      name: 'Bó hồng',
      price: '212000.00',
      shippingFee: '30000.00',
      subtotal: '212000.00',
      totalAmount: '242000.00',
      versionId,
    }
    const service = createOrderService(createClient({ data: designQuote, success: true }, requests))

    await expect(service.getDesignQuote(designId, versionId)).resolves.toEqual(designQuote)
    expect(requests[0]?.url).toBe('/api/v1/orders/design-quote')
    expect(requests[0]?.params).toEqual({ designId, versionId })
  })

  it('danh sách gửi page, limit và trả meta phân trang', async () => {
    const requests: InternalAxiosRequestConfig[] = []
    const summary = {
      canCancel: true,
      createdAt: detail.createdAt,
      deliveryDate: '2026-12-01',
      id: orderId,
      itemCount: 1,
      needsRefund: false,
      orderNumber: 'BC-261129-7K3F',
      paymentMethod: 'COD',
      paymentStatus: 'UNPAID',
      previewItems: [item],
      status: 'PENDING',
      totalAmount: '380000.00',
    }
    const meta = { hasNextPage: false, hasPreviousPage: false, limit: 10, page: 1, totalItems: 1, totalPages: 1 }
    const service = createOrderService(createClient({ data: [summary], meta, success: true }, requests))

    const result = await service.list(2)

    expect(result).toEqual({ meta, orders: [summary] })
    expect(requests[0]?.params).toEqual({ limit: 10, page: 2 })
  })

  it('xem chi tiết và huỷ đơn', async () => {
    const requests: InternalAxiosRequestConfig[] = []
    const service = createOrderService(createClient({ data: detail, success: true }, requests))

    await service.get(orderId)
    await service.cancel(orderId)
    await service.cancel(orderId, 'Đổi ý')

    expect(requests.map((request) => [request.method, request.url])).toEqual([
      ['get', `/api/v1/orders/${orderId}`],
      ['post', `/api/v1/orders/${orderId}/cancel`],
      ['post', `/api/v1/orders/${orderId}/cancel`],
    ])
    expect(JSON.parse(String(requests[1]?.data))).toEqual({})
    expect(JSON.parse(String(requests[2]?.data))).toEqual({ reason: 'Đổi ý' })
  })

  it('chuyển lỗi thiếu hàng 409 thành AppApiError kèm details', async () => {
    const issues = [
      {
        availableQuantity: 2,
        maxQuantity: 2,
        name: 'Bó hồng',
        productId,
        requestedQuantity: 5,
        status: 'INSUFFICIENT_STOCK',
      },
    ]
    const service = createOrderService(
      createClient(
        {
          error: { code: 'INSUFFICIENT_STOCK', details: { items: issues }, message: 'Không đủ hàng' },
          success: false,
        },
        [],
        409,
      ),
    )

    const error = await service
      .create({ addressId: 'a', deliveryDate: '2026-12-01', paymentMethod: 'COD', saveAddress: false })
      .catch((e) => e)

    expect(error).toMatchObject({ code: 'INSUFFICIENT_STOCK', status: 409 })
    expect(parseStockIssues(error.details)).toEqual(issues)
  })

  it('đặt đơn VNPay gửi paymentMethod VNPAY và đọc được đường dẫn thanh toán', async () => {
    const requests: InternalAxiosRequestConfig[] = []
    const payment = {
      expiresAt: '2026-11-29T03:15:00.000Z',
      orderId,
      paymentUrl: 'https://sandbox.vnpayment.vn/paymentv2/vpcpay.html?vnp_Amount=38000000',
      txnRef: 'BC261129-7K3F-1',
    }
    const service = createOrderService(
      createClient({ data: { ...detail, canPay: true, paymentMethod: 'VNPAY', payment }, success: true }, requests),
    )

    const order = await service.create({ addressId: 'a', deliveryDate: '2026-12-01', paymentMethod: 'VNPAY', saveAddress: false })

    expect(JSON.parse(String(requests[0]?.data))).toMatchObject({ paymentMethod: 'VNPAY' })
    expect(order.payment).toEqual(payment)
  })

  it('thanh toán lại gọi POST /pay của đơn và trả đường dẫn VNPay', async () => {
    const requests: InternalAxiosRequestConfig[] = []
    const link = {
      expiresAt: '2026-11-29T03:15:00.000Z',
      orderId,
      paymentUrl: 'https://sandbox.vnpayment.vn/paymentv2/vpcpay.html?x=1',
      txnRef: 'BC261129-7K3F-2',
    }
    const service = createOrderService(createClient({ data: link, success: true }, requests))

    await expect(service.pay(orderId)).resolves.toEqual(link)
    expect(requests[0]?.method).toBe('post')
    expect(requests[0]?.url).toBe('/api/v1/orders/' + orderId + '/pay')
  })

  it('báo kết quả VNPay về BE kèm nguyên các tham số vnp_*', async () => {
    const requests: InternalAxiosRequestConfig[] = []
    const result = { orderId, orderNumber: 'BC-261129-7K3F', outcome: 'PAID' }
    const service = createOrderService(createClient({ data: result, success: true }, requests))
    const params = { vnp_Amount: '38000000', vnp_ResponseCode: '00', vnp_SecureHash: 'abc' }

    await expect(service.confirmVnpayReturn(params)).resolves.toEqual(result)
    expect(requests[0]?.url).toBe('/api/v1/payments/vnpay/confirm')
    expect(JSON.parse(String(requests[0]?.data))).toEqual({ params })
  })

  it('từ chối kết quả thanh toán lạ', async () => {
    const service = createOrderService(
      createClient({ data: { orderId, orderNumber: 'X', outcome: 'LA' }, success: true }),
    )
    await expect(service.confirmVnpayReturn({})).rejects.toBeDefined()
  })

  it('từ chối trạng thái đơn lạ', async () => {
    const service = createOrderService(createClient({ data: { ...detail, status: 'LA' }, success: true }))

    await expect(service.get(orderId)).rejects.toBeDefined()
  })
})

describe('parseStockIssues', () => {
  it('trả mảng rỗng khi details sai cấu trúc', () => {
    expect(parseStockIssues(undefined)).toEqual([])
    expect(parseStockIssues({ items: 'x' })).toEqual([])
    expect(parseStockIssues({ items: [{ name: 'thiếu trường' }] })).toEqual([])
  })
})
