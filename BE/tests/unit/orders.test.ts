import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApiError } from '../../src/utils/api-error';

const repository = vi.hoisted(() => ({
    createOrder: vi.fn(),
    cancelPendingOrder: vi.fn(),
    findOrdersPage: vi.fn(),
    findOrderDetail: vi.fn(),
}));
const cartRepository = vi.hoisted(() => ({ findCartLines: vi.fn() }));

vi.mock('../../src/modules/orders/orders.repository', () => repository);
vi.mock('../../src/modules/cart/cart.repository', () => cartRepository);
vi.mock('../../src/modules/fulfillment/fulfillment.repository', () => ({ findCustomerJourneys: async () => [] }));
vi.mock('../../src/configs/db', () => ({ db: {}, pool: { end: () => Promise.resolve() } }));

const rules = await import('../../src/modules/orders/orders.rules');
const service = await import('../../src/modules/orders/orders.service');
const { createOrderSchema, listOrdersQuerySchema, cancelOrderSchema } = await import(
    '../../src/modules/orders/orders.schema'
);
const { default: app } = await import('../../src/app');

const userId = 'b75659a2-2a83-47a5-93ad-37ebfd2224cf';
const orderId = '4f1c6d1e-7b7f-4a3c-9f55-2b5cf3a1f002';
const addressId = '5a1c6d1e-7b7f-4a3c-9f55-2b5cf3a1f003';
const productId = '0e1c6d1e-7b7f-4a3c-9f55-2b5cf3a1f001';

// 2026-11-29 10:00 giờ Việt Nam = 03:00 UTC.
const NOW = new Date('2026-11-29T03:00:00Z');

async function rejection(promise: Promise<unknown>): Promise<ApiError> {
    try {
        await promise;
    } catch (error) {
        return error as ApiError;
    }
    throw new Error('Mong đợi promise bị reject');
}

function orderRow(overrides: Record<string, unknown> = {}) {
    return {
        id: orderId,
        orderNumber: 'BC-261129-7K3F',
        recipientName: 'Nguyễn Văn A',
        recipientPhone: '0901234567',
        shippingAddress: { province: 'TP. Hồ Chí Minh' },
        deliveryDate: '2026-12-01',
        deliveryNote: null,
        subtotal: '350000.00',
        shippingFee: '30000.00',
        discountAmount: '0.00',
        totalAmount: '380000.00',
        paymentMethod: 'COD',
        paymentStatus: 'UNPAID',
        status: 'PENDING',
        createdAt: '2026-11-29T03:00:00.000Z',
        ...overrides,
    };
}

function itemRow(overrides: Record<string, unknown> = {}) {
    return {
        orderId,
        productId,
        name: 'Bó hồng pastel',
        quantity: 1,
        unitPrice: '350000.00',
        lineTotal: '350000.00',
        imageUrl: null,
        imageAlt: null,
        ...overrides,
    };
}

const validBody = {
    address: {
        recipientName: 'Nguyễn Văn A',
        recipientPhone: '0901 234 567',
        province: 'TP. Hồ Chí Minh',
        addressLine: '12 Nguyễn Huệ',
    },
    deliveryDate: '2026-12-01',
};

beforeEach(() => {
    vi.clearAllMocks();
});

describe('phí ship và tổng tiền', () => {
    it('thu 30.000đ khi tạm tính dưới 500.000đ', () => {
        expect(rules.computeTotals(49_999_900)).toMatchObject({
            shippingFee: '30000.00',
            totalAmount: '529999.00',
        });
        expect(rules.computeTotals(35_000_000)).toEqual({
            subtotal: '350000.00',
            shippingFee: '30000.00',
            discountAmount: '0.00',
            totalAmount: '380000.00',
        });
    });

    it('miễn phí ship khi tạm tính từ 500.000đ trở lên', () => {
        expect(rules.computeTotals(50_000_000)).toMatchObject({ shippingFee: '0.00', totalAmount: '500000.00' });
        expect(rules.computeTotals(80_000_000).shippingFee).toBe('0.00');
    });

    it('giỏ trống không thu phí ship', () => {
        expect(rules.computeTotals(0)).toMatchObject({ shippingFee: '0.00', totalAmount: '0.00' });
    });

    it('tổng luôn thỏa ràng buộc total = subtotal + ship - discount của DB', () => {
        const totals = rules.computeTotals(12_345_600);
        const expected = rules.toMinor(totals.subtotal) + rules.toMinor(totals.shippingFee) - rules.toMinor(totals.discountAmount);
        expect(rules.toMinor(totals.totalAmount)).toBe(expected);
    });
});

describe('ngày giao', () => {
    it('lấy ngày hiện tại theo giờ Việt Nam, kể cả khi UTC vẫn là hôm trước', () => {
        expect(rules.vietnamToday(new Date('2026-11-29T20:00:00Z'))).toBe('2026-11-30');
        expect(rules.vietnamToday(new Date('2026-11-29T03:00:00Z'))).toBe('2026-11-29');
    });

    it('cho phép từ ngày mai tới 30 ngày', () => {
        expect(rules.deliveryDateRange(NOW)).toEqual({ min: '2026-11-30', max: '2026-12-29' });
        expect(rules.isDeliveryDateAllowed('2026-11-30', NOW)).toBe(true);
        expect(rules.isDeliveryDateAllowed('2026-12-29', NOW)).toBe(true);
    });

    it('từ chối hôm nay, ngày đã qua và quá 30 ngày', () => {
        expect(rules.isDeliveryDateAllowed('2026-11-29', NOW)).toBe(false);
        expect(rules.isDeliveryDateAllowed('2026-11-01', NOW)).toBe(false);
        expect(rules.isDeliveryDateAllowed('2026-12-30', NOW)).toBe(false);
    });

    it('cộng ngày qua ranh giới tháng và năm', () => {
        expect(rules.addDays('2026-12-31', 1)).toBe('2027-01-01');
        expect(rules.addDays('2026-02-28', 1)).toBe('2026-03-01');
    });
});

describe('mã đơn hàng', () => {
    it('có dạng BC-YYMMDD-XXXX theo ngày Việt Nam', () => {
        expect(rules.generateOrderNumber(NOW)).toMatch(/^BC-261129-[A-Z2-9]{4}$/);
    });

    it('không chứa ký tự dễ nhầm O, 0, I, 1', () => {
        const alphabetSize = 32;
        for (let index = 0; index < alphabetSize; index += 1) {
            const code = rules.generateOrderNumber(NOW, () => index);
            expect(code.slice('BC-261129-'.length)).not.toMatch(/[O0I1]/);
        }
    });

    it('tối đa 40 ký tự theo schema', () => {
        expect(rules.generateOrderNumber(NOW).length).toBeLessThanOrEqual(40);
    });
});

describe('kiểm tra tồn khi đặt hàng', () => {
    const base = { productId, name: 'Bó hồng', price: '350000.00', quantity: 2, productActive: true, available: 5 };

    it('không có vấn đề khi đủ hàng', () => {
        expect(rules.findStockIssues([base])).toEqual([]);
    });

    it('báo hết hàng, thiếu hàng và ngừng bán', () => {
        const issues = rules.findStockIssues([
            { ...base, productId: 'a', available: 0 },
            { ...base, productId: 'b', quantity: 9, available: 4 },
            { ...base, productId: 'c', productActive: false },
        ]);

        expect(issues.map((issue) => [issue.productId, issue.status])).toEqual([
            ['a', 'OUT_OF_STOCK'],
            ['b', 'INSUFFICIENT_STOCK'],
            ['c', 'UNAVAILABLE'],
        ]);
        expect(issues[1]).toMatchObject({ requestedQuantity: 9, availableQuantity: 4, maxQuantity: 4 });
        expect(issues[2]).toMatchObject({ availableQuantity: 0, maxQuantity: 0 });
    });

    it('chỉ khách huỷ được đơn PENDING', () => {
        expect(rules.canCustomerCancel('PENDING')).toBe(true);
        expect(['CONFIRMED', 'PROCESSING', 'SHIPPING', 'COMPLETED', 'CANCELLED'].some(rules.canCustomerCancel)).toBe(false);
    });
});

describe('validate dữ liệu đặt hàng', () => {
    it('chấp nhận địa chỉ nhập mới và chuẩn hóa số điện thoại', () => {
        const parsed = createOrderSchema.parse(validBody);

        expect(parsed.address?.recipientPhone).toBe('0901234567');
        expect(parsed.paymentMethod).toBe('COD');
        expect(parsed.saveAddress).toBe(false);
    });

    it('chấp nhận địa chỉ đã lưu', () => {
        expect(createOrderSchema.safeParse({ addressId, deliveryDate: '2026-12-01' }).success).toBe(true);
    });

    it('từ chối khi vừa có addressId vừa có address, hoặc thiếu cả hai', () => {
        expect(createOrderSchema.safeParse({ ...validBody, addressId }).success).toBe(false);
        expect(createOrderSchema.safeParse({ deliveryDate: '2026-12-01' }).success).toBe(false);
    });

    it.each(['2026-12-1', '01/12/2026', '2026-02-30', 'abc', ''])('từ chối ngày giao %j', (deliveryDate) => {
        expect(createOrderSchema.safeParse({ ...validBody, deliveryDate }).success).toBe(false);
    });

    it('chỉ nhận COD hoặc VNPAY và từ chối field lạ (không cho client gửi giá)', () => {
        expect(createOrderSchema.safeParse({ ...validBody, paymentMethod: 'VNPAY' }).success).toBe(true);
        expect(createOrderSchema.safeParse({ ...validBody, paymentMethod: 'MOMO' }).success).toBe(false);
        expect(createOrderSchema.safeParse({ ...validBody, totalAmount: 1 }).success).toBe(false);
        expect(createOrderSchema.safeParse({ ...validBody, shippingFee: 0 }).success).toBe(false);
    });

    it.each(['123', 'abcdefghij', '0901 23', '+1 202 555 0100'])('từ chối số điện thoại %j', (recipientPhone) => {
        expect(
            createOrderSchema.safeParse({ ...validBody, address: { ...validBody.address, recipientPhone } }).success,
        ).toBe(false);
    });

    it('phân trang đơn hàng có giá trị mặc định và giới hạn', () => {
        expect(listOrdersQuerySchema.parse({})).toEqual({ page: 1, limit: 10 });
        expect(listOrdersQuerySchema.safeParse({ limit: '51' }).success).toBe(false);
    });

    it('lý do huỷ là tùy chọn nhưng không được rỗng', () => {
        expect(cancelOrderSchema.safeParse({}).success).toBe(true);
        expect(cancelOrderSchema.safeParse({ reason: '   ' }).success).toBe(false);
    });
});

describe('tạo đơn hàng', () => {
    it('thành công trả chi tiết đơn', async () => {
        repository.createOrder.mockResolvedValue({ status: 'OK', orderId });
        repository.findOrderDetail.mockResolvedValue({ order: orderRow(), items: [itemRow()], history: [] });

        const input = createOrderSchema.parse(validBody);
        const view = await service.createOrder(userId, input, NOW);

        expect(view).toMatchObject({ orderNumber: 'BC-261129-7K3F', status: 'PENDING', canCancel: true });
        expect(repository.createOrder).toHaveBeenCalledWith({
            userId,
            address: { kind: 'new', value: input.address, save: false },
            deliveryDate: '2026-12-01',
            deliveryNote: null,
            paymentMethod: 'COD',
            now: NOW,
        });
    });

    it('dùng địa chỉ đã lưu khi có addressId', async () => {
        repository.createOrder.mockResolvedValue({ status: 'OK', orderId });
        repository.findOrderDetail.mockResolvedValue({ order: orderRow(), items: [itemRow()], history: [] });

        await service.createOrder(userId, createOrderSchema.parse({ addressId, deliveryDate: '2026-12-01' }), NOW);

        expect(repository.createOrder).toHaveBeenCalledWith(
            expect.objectContaining({ address: { kind: 'saved', addressId } }),
        );
    });

    it('từ chối ngày giao ngoài khoảng mà không chạm DB', async () => {
        const input = createOrderSchema.parse({ ...validBody, deliveryDate: '2026-11-29' });

        const error = await rejection(service.createOrder(userId, input, NOW));

        expect(error).toMatchObject({ statusCode: 422, code: 'INVALID_DELIVERY_DATE' });
        expect(error.details).toEqual({ minDeliveryDate: '2026-11-30', maxDeliveryDate: '2026-12-29' });
        expect(repository.createOrder).not.toHaveBeenCalled();
    });

    it('thiếu hàng trả 409 kèm danh sách dòng thiếu', async () => {
        const issues = [
            {
                productId,
                name: 'Bó hồng',
                requestedQuantity: 5,
                availableQuantity: 2,
                maxQuantity: 2,
                status: 'INSUFFICIENT_STOCK',
            },
        ];
        repository.createOrder.mockResolvedValue({ status: 'STOCK_ISSUES', issues });

        const error = await rejection(service.createOrder(userId, createOrderSchema.parse(validBody), NOW));

        expect(error).toMatchObject({ statusCode: 409, code: 'INSUFFICIENT_STOCK' });
        expect(error.details).toEqual({ items: issues });
    });

    it.each([
        [{ status: 'CART_EMPTY' }, 422, 'CART_EMPTY'],
        [{ status: 'ADDRESS_NOT_FOUND' }, 404, 'ADDRESS_NOT_FOUND'],
        [{ status: 'ORDER_NUMBER_EXHAUSTED' }, 503, 'ORDER_NUMBER_UNAVAILABLE'],
    ])('kết quả repository %j', async (result, statusCode, code) => {
        repository.createOrder.mockResolvedValue(result);

        const error = await rejection(service.createOrder(userId, createOrderSchema.parse(validBody), NOW));

        expect(error).toMatchObject({ statusCode, code });
    });
});

describe('huỷ đơn hàng', () => {
    it('huỷ thành công trả chi tiết đơn mới', async () => {
        repository.cancelPendingOrder.mockResolvedValue({ status: 'OK' });
        repository.findOrderDetail.mockResolvedValue({
            order: orderRow({ status: 'CANCELLED' }),
            items: [itemRow()],
            history: [],
        });

        const view = await service.cancelOrder(userId, orderId, 'Đổi ý');

        expect(repository.cancelPendingOrder).toHaveBeenCalledWith(userId, orderId, 'Đổi ý');
        expect(view).toMatchObject({ status: 'CANCELLED', canCancel: false });
    });

    it.each([
        [{ status: 'ORDER_NOT_FOUND' }, 404, 'ORDER_NOT_FOUND'],
        [{ status: 'NOT_CANCELLABLE' }, 422, 'ORDER_NOT_CANCELLABLE'],
    ])('kết quả repository %j', async (result, statusCode, code) => {
        repository.cancelPendingOrder.mockResolvedValue(result);

        const error = await rejection(service.cancelOrder(userId, orderId, null));

        expect(error).toMatchObject({ statusCode, code });
    });
});

describe('đọc đơn hàng', () => {
    it('đơn không thuộc người dùng hoặc không tồn tại trả 404', async () => {
        repository.findOrderDetail.mockResolvedValue(null);

        const error = await rejection(service.getOrder(userId, orderId));

        expect(error).toMatchObject({ statusCode: 404, code: 'ORDER_NOT_FOUND' });
    });

    it('danh sách đếm số lượng, giới hạn xem trước 3 dòng và phân trang', async () => {
        const items = [1, 2, 3, 4].map((n) => itemRow({ name: `Sản phẩm ${n}`, quantity: n }));
        repository.findOrdersPage.mockResolvedValue({ orders: [orderRow()], items, total: 25 });

        const { orders, meta } = await service.listOrders(userId, { page: 2, limit: 10 });

        expect(orders[0]).toMatchObject({ itemCount: 10, canCancel: true });
        expect(orders[0]!.previewItems).toHaveLength(3);
        expect(meta).toEqual({
            page: 2,
            limit: 10,
            totalItems: 25,
            totalPages: 3,
            hasNextPage: true,
            hasPreviousPage: true,
        });
    });

    it('danh sách trống có totalPages = 0', async () => {
        repository.findOrdersPage.mockResolvedValue({ orders: [], items: [], total: 0 });

        const { meta } = await service.listOrders(userId, { page: 1, limit: 10 });

        expect(meta).toMatchObject({ totalPages: 0, hasNextPage: false, hasPreviousPage: false });
    });
});

describe('báo giá checkout', () => {
    it('tính tạm tính từ giỏ và trả khoảng ngày giao', async () => {
        cartRepository.findCartLines.mockResolvedValue([
            {
                productId,
                name: 'Bó hồng',
                slug: 'bo-hong',
                price: '200000.00',
                productActive: true,
                quantity: 2,
                onHandQty: 10,
                reservedQty: 0,
                imageUrl: null,
                imageAlt: null,
            },
        ]);

        const quote = await service.getCheckoutQuote(userId, NOW);

        expect(quote).toMatchObject({
            subtotal: '400000.00',
            shippingFee: '30000.00',
            totalAmount: '430000.00',
            freeShippingThreshold: '500000.00',
            minDeliveryDate: '2026-11-30',
            maxDeliveryDate: '2026-12-29',
        });
        expect(quote.cart.hasIssues).toBe(false);
    });
});

describe('route đơn hàng yêu cầu đăng nhập', () => {
    it.each([
        ['get', '/api/v1/orders'],
        ['get', '/api/v1/orders/quote'],
        ['post', '/api/v1/orders'],
        ['get', `/api/v1/orders/${orderId}`],
        ['post', `/api/v1/orders/${orderId}/cancel`],
    ] as const)('%s %s trả 401 khi chưa đăng nhập', async (method, path) => {
        const response = await request(app)[method](path);

        expect(response.status).toBe(401);
        expect(response.body.error.code).toBe('AUTHENTICATION_REQUIRED');
    });
});
