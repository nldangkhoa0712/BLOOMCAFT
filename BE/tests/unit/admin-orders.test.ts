import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApiError } from '../../src/utils/api-error';

const database = vi.hoisted(() => ({ rows: [] as unknown[] }));
const repository = vi.hoisted(() => ({
    findAdminOrders: vi.fn(),
    findAdminOrderDetail: vi.fn(),
    changeOrderStatus: vi.fn(),
}));

vi.mock('../../src/modules/admin-orders/admin-orders.repository', () => repository);
vi.mock('../../src/configs/db', () => {
    const chain = {
        from: () => chain,
        where: () => chain,
        limit: () => Promise.resolve(database.rows),
    };
    return { db: { select: () => chain }, pool: { end: () => Promise.resolve() } };
});

const rules = await import('../../src/modules/admin-orders/admin-orders.rules');
const service = await import('../../src/modules/admin-orders/admin-orders.service');
const { adminOrderListQuerySchema, updateOrderStatusSchema } = await import(
    '../../src/modules/admin-orders/admin-orders.schema'
);
const { escapeLikePattern, containsPattern } = await import('../../src/utils/sql-like');
const { signAccessToken } = await import('../../src/utils/jwt');
const { default: app } = await import('../../src/app');

const adminId = 'b75659a2-2a83-47a5-93ad-37ebfd2224cf';
const orderId = '4f1c6d1e-7b7f-4a3c-9f55-2b5cf3a1f002';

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
        status: 'PENDING',
        paymentStatus: 'UNPAID',
        paymentMethod: 'COD',
        totalAmount: '380000.00',
        deliveryDate: '2026-12-01',
        createdAt: '2026-11-29T03:00:00.000Z',
        recipientName: 'Nguyễn Văn A',
        recipientPhone: '0901234567',
        customerEmail: 'a@example.com',
        ...overrides,
    };
}

function detailRow(overrides: Record<string, unknown> = {}) {
    return {
        ...orderRow(),
        shippingAddress: { province: 'TP. Hồ Chí Minh' },
        deliveryNote: null,
        subtotal: '350000.00',
        shippingFee: '30000.00',
        discountAmount: '0.00',
        customerId: 'c1c6d1e0-7b7f-4a3c-9f55-2b5cf3a1f009',
        customerName: 'Nguyễn Văn A',
        ...overrides,
    };
}

beforeEach(() => {
    vi.clearAllMocks();
    database.rows = [{ id: adminId, status: 'ACTIVE' }];
});

describe('chuyển trạng thái đơn hàng', () => {
    it('đi tiến đúng từng bước', () => {
        expect(rules.isValidTransition('PENDING', 'CONFIRMED')).toBe(true);
        expect(rules.isValidTransition('CONFIRMED', 'PROCESSING')).toBe(true);
        expect(rules.isValidTransition('PROCESSING', 'SHIPPING')).toBe(true);
        expect(rules.isValidTransition('SHIPPING', 'COMPLETED')).toBe(true);
    });

    it('không được nhảy cóc, đi lùi hoặc lặp lại trạng thái', () => {
        expect(rules.isValidTransition('PENDING', 'PROCESSING')).toBe(false);
        expect(rules.isValidTransition('PENDING', 'COMPLETED')).toBe(false);
        expect(rules.isValidTransition('SHIPPING', 'PROCESSING')).toBe(false);
        expect(rules.isValidTransition('CONFIRMED', 'CONFIRMED')).toBe(false);
    });

    it.each(['PENDING', 'CONFIRMED', 'PROCESSING'])('admin huỷ được đơn %s', (status) => {
        expect(rules.isValidTransition(status, 'CANCELLED')).toBe(true);
    });

    it.each(['SHIPPING', 'COMPLETED', 'CANCELLED'])('admin không huỷ được đơn %s', (status) => {
        expect(rules.isValidTransition(status, 'CANCELLED')).toBe(false);
    });

    it('trạng thái cuối không còn bước kế tiếp', () => {
        expect(rules.allowedTransitions('COMPLETED')).toEqual({ next: null, canCancel: false });
        expect(rules.allowedTransitions('CANCELLED')).toEqual({ next: null, canCancel: false });
        expect(rules.allowedTransitions('PENDING')).toEqual({ next: 'CONFIRMED', canCancel: true });
        expect(rules.allowedTransitions('SHIPPING')).toEqual({ next: 'COMPLETED', canCancel: false });
    });

    it('trạng thái lạ không có bước hợp lệ', () => {
        expect(rules.nextStatusOf('KHONG_CO')).toBeNull();
        expect(rules.isValidTransition('KHONG_CO', 'CONFIRMED')).toBe(false);
    });
});

describe('trạng thái thanh toán', () => {
    it('COD hoàn thành thì tự chuyển PAID', () => {
        expect(rules.paymentStatusAfter('COMPLETED', 'COD', 'UNPAID')).toBe('PAID');
    });

    it('đơn huỷ giữ UNPAID và các bước khác không đổi thanh toán', () => {
        expect(rules.paymentStatusAfter('CANCELLED', 'COD', 'UNPAID')).toBe('UNPAID');
        expect(rules.paymentStatusAfter('SHIPPING', 'COD', 'UNPAID')).toBe('UNPAID');
        expect(rules.paymentStatusAfter('CONFIRMED', 'COD', 'UNPAID')).toBe('UNPAID');
    });

    it('không đổi thanh toán của phương thức khác COD hoặc đơn đã thanh toán', () => {
        expect(rules.paymentStatusAfter('COMPLETED', 'VNPAY', 'UNPAID')).toBe('UNPAID');
        expect(rules.paymentStatusAfter('COMPLETED', 'COD', 'PAID')).toBe('PAID');
        expect(rules.paymentStatusAfter('COMPLETED', 'COD', 'REFUNDED')).toBe('REFUNDED');
    });
});

describe('validate dữ liệu quản trị đơn hàng', () => {
    it('danh sách có giá trị mặc định 20 dòng', () => {
        expect(adminOrderListQuerySchema.parse({})).toEqual({ page: 1, limit: 20 });
    });

    it('nhận bộ lọc hợp lệ', () => {
        const parsed = adminOrderListQuerySchema.parse({
            status: 'PENDING',
            paymentStatus: 'UNPAID',
            deliveryFrom: '2026-12-01',
            deliveryTo: '2026-12-31',
            search: '  BC-26  ',
        });

        expect(parsed).toMatchObject({ status: 'PENDING', search: 'BC-26', limit: 20 });
    });

    it('từ chối trạng thái lạ, ngày sai và khoảng ngày ngược', () => {
        expect(adminOrderListQuerySchema.safeParse({ status: 'LA' }).success).toBe(false);
        expect(adminOrderListQuerySchema.safeParse({ deliveryFrom: '2026-02-30' }).success).toBe(false);
        expect(
            adminOrderListQuerySchema.safeParse({ deliveryFrom: '2026-12-31', deliveryTo: '2026-12-01' }).success,
        ).toBe(false);
        expect(adminOrderListQuerySchema.safeParse({ limit: '101' }).success).toBe(false);
        expect(adminOrderListQuerySchema.safeParse({ lạ: 'x' }).success).toBe(false);
    });

    it('huỷ đơn bắt buộc có lý do', () => {
        expect(updateOrderStatusSchema.safeParse({ status: 'CANCELLED' }).success).toBe(false);
        expect(updateOrderStatusSchema.safeParse({ status: 'CANCELLED', reason: '   ' }).success).toBe(false);
        expect(updateOrderStatusSchema.safeParse({ status: 'CANCELLED', reason: 'Hết hoa' }).success).toBe(true);
    });

    it('các bước tiến không cần lý do và không nhận PENDING', () => {
        expect(updateOrderStatusSchema.safeParse({ status: 'CONFIRMED' }).success).toBe(true);
        expect(updateOrderStatusSchema.safeParse({ status: 'PENDING' }).success).toBe(false);
        expect(updateOrderStatusSchema.safeParse({ status: 'CONFIRMED', extra: 1 }).success).toBe(false);
    });
});

describe('tìm kiếm an toàn', () => {
    it('escape ký tự đặc biệt của LIKE', () => {
        expect(escapeLikePattern('50%_off\\')).toBe('50\\%\\_off\\\\');
        expect(containsPattern('a_b')).toBe('%a\\_b%');
    });
});

describe('danh sách đơn quản trị', () => {
    it('ghép số lượng sản phẩm và phân trang', async () => {
        repository.findAdminOrders.mockResolvedValue({
            rows: [orderRow(), orderRow({ id: 'khac' })],
            itemCounts: new Map([[orderId, 3]]),
            total: 45,
        });

        const { orders, meta } = await service.listAdminOrders({ page: 2, limit: 20 });

        expect(orders.map((order) => order.itemCount)).toEqual([3, 0]);
        expect(orders[0]).toMatchObject({ customerEmail: 'a@example.com', orderNumber: 'BC-261129-7K3F' });
        expect(meta).toEqual({
            page: 2,
            limit: 20,
            totalItems: 45,
            totalPages: 3,
            hasNextPage: true,
            hasPreviousPage: true,
        });
    });

    it('danh sách trống có totalPages = 0', async () => {
        repository.findAdminOrders.mockResolvedValue({ rows: [], itemCounts: new Map(), total: 0 });

        const { meta } = await service.listAdminOrders({ page: 1, limit: 20 });

        expect(meta).toMatchObject({ totalPages: 0, hasNextPage: false, hasPreviousPage: false });
    });
});

describe('chi tiết đơn quản trị', () => {
    it('trả khách, sản phẩm, người đổi trạng thái và các bước cho phép', async () => {
        repository.findAdminOrderDetail.mockResolvedValue({
            order: detailRow(),
            items: [
                {
                    orderId,
                    productId: 'p1',
                    name: 'Bó hồng',
                    quantity: 1,
                    unitPrice: '350000.00',
                    lineTotal: '350000.00',
                    imageUrl: null,
                    imageAlt: null,
                },
            ],
            history: [
                {
                    fromStatus: null,
                    toStatus: 'PENDING',
                    reason: 'Khách đặt hàng',
                    createdAt: '2026-11-29T03:00:00.000Z',
                    changedById: 'c1',
                    changedByName: 'Nguyễn Văn A',
                },
                {
                    fromStatus: 'PENDING',
                    toStatus: 'CONFIRMED',
                    reason: null,
                    createdAt: '2026-11-29T04:00:00.000Z',
                    changedById: null,
                    changedByName: null,
                },
            ],
        });

        const view = await service.getAdminOrder(orderId);

        expect(view.customer).toMatchObject({ email: 'a@example.com', fullName: 'Nguyễn Văn A' });
        expect(view.transitions).toEqual({ next: 'CONFIRMED', canCancel: true });
        expect(view.history[0]!.changedBy).toEqual({ id: 'c1', fullName: 'Nguyễn Văn A' });
        expect(view.history[1]!.changedBy).toBeNull();
        expect(view.items[0]).toMatchObject({ image: null, lineTotal: '350000.00' });
    });

    it('đơn không tồn tại trả 404', async () => {
        repository.findAdminOrderDetail.mockResolvedValue(null);

        const error = await rejection(service.getAdminOrder(orderId));

        expect(error).toMatchObject({ statusCode: 404, code: 'ORDER_NOT_FOUND' });
    });
});

describe('đổi trạng thái qua service', () => {
    beforeEach(() => {
        repository.findAdminOrderDetail.mockResolvedValue({
            order: detailRow({ status: 'CONFIRMED' }),
            items: [],
            history: [],
        });
    });

    it('thành công trả chi tiết đơn mới và truyền người thực hiện', async () => {
        repository.changeOrderStatus.mockResolvedValue({ status: 'OK' });

        const view = await service.updateOrderStatus(adminId, orderId, { status: 'CONFIRMED' });

        expect(repository.changeOrderStatus).toHaveBeenCalledWith(adminId, orderId, 'CONFIRMED', null);
        expect(view.status).toBe('CONFIRMED');
    });

    it('truyền lý do khi huỷ', async () => {
        repository.changeOrderStatus.mockResolvedValue({ status: 'OK' });

        await service.updateOrderStatus(adminId, orderId, { status: 'CANCELLED', reason: 'Hết hoa' });

        expect(repository.changeOrderStatus).toHaveBeenCalledWith(adminId, orderId, 'CANCELLED', 'Hết hoa');
    });

    it('bước không hợp lệ trả 422 kèm trạng thái hiện tại và bước cho phép', async () => {
        repository.changeOrderStatus.mockResolvedValue({ status: 'INVALID_TRANSITION', currentStatus: 'SHIPPING' });

        const error = await rejection(service.updateOrderStatus(adminId, orderId, { status: 'CANCELLED', reason: 'x' }));

        expect(error).toMatchObject({ statusCode: 422, code: 'INVALID_STATUS_TRANSITION' });
        expect(error.details).toEqual({ currentStatus: 'SHIPPING', next: 'COMPLETED', canCancel: false });
    });

    it('tồn kho lệch trả 409 kèm sản phẩm', async () => {
        repository.changeOrderStatus.mockResolvedValue({ status: 'INVENTORY_MISMATCH', productId: 'p1' });

        const error = await rejection(service.updateOrderStatus(adminId, orderId, { status: 'SHIPPING' }));

        expect(error).toMatchObject({ statusCode: 409, code: 'INVENTORY_MISMATCH' });
        expect(error.details).toEqual({ productId: 'p1' });
    });

    it('đơn không tồn tại trả 404', async () => {
        repository.changeOrderStatus.mockResolvedValue({ status: 'ORDER_NOT_FOUND' });

        const error = await rejection(service.updateOrderStatus(adminId, orderId, { status: 'CONFIRMED' }));

        expect(error).toMatchObject({ statusCode: 404, code: 'ORDER_NOT_FOUND' });
    });
});

describe('route quản trị đơn hàng yêu cầu role ADMIN', () => {
    const routes = [
        ['get', '/api/v1/admin/orders'],
        ['get', `/api/v1/admin/orders/${orderId}`],
        ['patch', `/api/v1/admin/orders/${orderId}/status`],
    ] as const;

    it.each(routes)('%s %s trả 401 khi chưa đăng nhập', async (method, path) => {
        const response = await request(app)[method](path);

        expect(response.status).toBe(401);
        expect(response.body.error.code).toBe('AUTHENTICATION_REQUIRED');
    });

    it.each(routes)('%s %s trả 403 khi là CUSTOMER', async (method, path) => {
        const token = signAccessToken({ sub: adminId, roles: ['CUSTOMER'] });
        const response = await request(app)[method](path).set('Authorization', `Bearer ${token}`);

        expect(response.status).toBe(403);
        expect(response.body.error.code).toBe('FORBIDDEN');
    });

    it('ADMIN gửi bộ lọc sai bị từ chối 422 trước khi chạm DB', async () => {
        const token = signAccessToken({ sub: adminId, roles: ['ADMIN'] });
        const response = await request(app).get('/api/v1/admin/orders?status=LA').set('Authorization', `Bearer ${token}`);

        expect(response.status).toBe(422);
        expect(repository.findAdminOrders).not.toHaveBeenCalled();
    });

    it('ADMIN huỷ đơn không có lý do bị từ chối 422', async () => {
        const token = signAccessToken({ sub: adminId, roles: ['ADMIN'] });
        const response = await request(app)
            .patch(`/api/v1/admin/orders/${orderId}/status`)
            .set('Authorization', `Bearer ${token}`)
            .send({ status: 'CANCELLED' });

        expect(response.status).toBe(422);
        expect(repository.changeOrderStatus).not.toHaveBeenCalled();
    });

    it('ADMIN gửi orderId không phải UUID bị từ chối 422', async () => {
        const token = signAccessToken({ sub: adminId, roles: ['ADMIN'] });
        const response = await request(app).get('/api/v1/admin/orders/khong-phai-uuid').set('Authorization', `Bearer ${token}`);

        expect(response.status).toBe(422);
    });
});
