import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApiError } from '../../src/utils/api-error';

const database = vi.hoisted(() => ({ rows: [] as unknown[] }));
const repository = vi.hoisted(() => ({
    findAdminOrders: vi.fn(),
    findAdminOrderDetail: vi.fn(),
    changeOrderStatus: vi.fn(),
    changeOrderDelivery: vi.fn(),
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
const { updateOrderDeliverySchema } = await import('../../src/modules/admin-orders/admin-orders.schema');
const { buildOrderDetail } = await import('../../src/modules/orders/orders.service');
const { signAccessToken } = await import('../../src/utils/jwt');
const { default: app } = await import('../../src/app');

const adminId = 'b75659a2-2a83-47a5-93ad-37ebfd2224cf';
const orderId = '4f1c6d1e-7b7f-4a3c-9f55-2b5cf3a1f002';
const NOW = new Date('2026-12-02T03:00:00.000Z'); // 10:00 ngày 2026-12-02 giờ Việt Nam

async function rejection(promise: Promise<unknown>): Promise<ApiError> {
    try {
        await promise;
    } catch (error) {
        return error as ApiError;
    }
    throw new Error('Mong đợi promise bị reject');
}

const address = {
    recipientName: 'Nguyễn Văn A',
    recipientPhone: '0901234567',
    province: 'TP. Hồ Chí Minh',
    ward: 'Phường Bến Nghé',
    addressLine: '12 Nguyễn Huệ',
};

function detailRow(overrides: Record<string, unknown> = {}) {
    return {
        id: orderId,
        orderNumber: 'BC-261202-7K3F',
        status: 'CONFIRMED',
        paymentStatus: 'UNPAID',
        paymentMethod: 'COD',
        totalAmount: '380000.00',
        deliveryDate: '2026-12-05',
        createdAt: '2026-12-01T03:00:00.000Z',
        recipientName: address.recipientName,
        recipientPhone: address.recipientPhone,
        customerEmail: 'a@example.com',
        shippingAddress: address,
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

describe('quy tắc sửa thông tin giao', () => {
    it.each(['PENDING', 'CONFIRMED', 'PROCESSING'])('cho sửa khi đơn ở %s', (status) => {
        expect(rules.canAdminEditDelivery(status)).toBe(true);
    });

    it.each(['SHIPPING', 'COMPLETED', 'CANCELLED', 'KHAC'])('chặn sửa khi đơn ở %s', (status) => {
        expect(rules.canAdminEditDelivery(status)).toBe(false);
    });

    it('so sánh địa chỉ bỏ qua khác biệt ward null và undefined', () => {
        expect(rules.isSameShippingAddress({ ...address, ward: null }, { ...address, ward: null })).toBe(true);
        expect(rules.isSameShippingAddress(address, { ...address, addressLine: '13 Nguyễn Huệ' })).toBe(false);
    });

    it('đọc địa chỉ từ JSON của đơn và trả null khi thiếu trường', () => {
        expect(rules.readShippingAddress(address)).toEqual({ ...address });
        expect(rules.readShippingAddress({ ...address, ward: undefined })).toMatchObject({ ward: null });
        expect(rules.readShippingAddress({ province: 'x' })).toBeNull();
        expect(rules.readShippingAddress(null)).toBeNull();
    });

    it('mô tả thay đổi gồm lý do, ngày và địa chỉ cũ mới', () => {
        const text = rules.describeDeliveryChange({
            reason: 'Khách đổi lịch',
            before: { address, deliveryDate: '2026-12-05' },
            after: { address: { ...address, addressLine: '99 Lê Lợi' }, deliveryDate: '2026-12-06' },
        });

        expect(text).toContain('Sửa thông tin giao');
        expect(text).toContain('Khách đổi lịch');
        expect(text).toContain('2026-12-05');
        expect(text).toContain('2026-12-06');
        expect(text).toContain('12 Nguyễn Huệ');
        expect(text).toContain('99 Lê Lợi');
    });

    it('chỉ nhắc phần có thay đổi', () => {
        const text = rules.describeDeliveryChange({
            reason: 'Đổi ngày',
            before: { address, deliveryDate: '2026-12-05' },
            after: { address, deliveryDate: '2026-12-06' },
        });

        expect(text).toContain('Ngày giao');
        expect(text).not.toContain('Địa chỉ');
    });
});

describe('schema sửa thông tin giao', () => {
    it('chấp nhận chỉ đổi ngày kèm lý do', () => {
        const parsed = updateOrderDeliverySchema.safeParse({ deliveryDate: '2026-12-06', reason: 'Khách đổi lịch' });
        expect(parsed.success).toBe(true);
    });

    it('chấp nhận chỉ đổi địa chỉ kèm lý do', () => {
        const parsed = updateOrderDeliverySchema.safeParse({ address, reason: 'Sai số nhà' });
        expect(parsed.success).toBe(true);
    });

    it('từ chối khi không có địa chỉ lẫn ngày giao', () => {
        expect(updateOrderDeliverySchema.safeParse({ reason: 'Không đổi gì' }).success).toBe(false);
    });

    it('từ chối khi thiếu hoặc quá ngắn lý do', () => {
        expect(updateOrderDeliverySchema.safeParse({ deliveryDate: '2026-12-06' }).success).toBe(false);
        expect(updateOrderDeliverySchema.safeParse({ deliveryDate: '2026-12-06', reason: 'ab' }).success).toBe(false);
        expect(updateOrderDeliverySchema.safeParse({ deliveryDate: '2026-12-06', reason: '   ' }).success).toBe(false);
    });

    it('từ chối ngày sai định dạng và trường thừa', () => {
        expect(updateOrderDeliverySchema.safeParse({ deliveryDate: '06/12/2026', reason: 'Đổi ngày' }).success).toBe(false);
        expect(updateOrderDeliverySchema.safeParse({ deliveryDate: '2026-12-06', reason: 'Đổi ngày', status: 'X' }).success).toBe(false);
        expect(updateOrderDeliverySchema.safeParse({ address: { ...address, label: 'Nhà' }, reason: 'Đổi' }).success).toBe(false);
    });

    it('chuẩn hoá số điện thoại cùng quy ước với checkout (bỏ khoảng trắng)', () => {
        const parsed = updateOrderDeliverySchema.parse({ address: { ...address, recipientPhone: '0901 234 567' }, reason: 'Đổi số' });
        expect(parsed.address?.recipientPhone).toBe('0901234567');
    });
});

describe('chi tiết đơn có thông tin sửa giao', () => {
    beforeEach(() => {
        repository.findAdminOrderDetail.mockResolvedValue({ order: detailRow(), items: [], history: [] });
    });

    it('báo được sửa và khoảng ngày hợp lệ theo giờ Việt Nam', () => {
        const view = service.buildAdminOrderDetail(detailRow() as never, [], [], NOW);

        expect(view.canEditDelivery).toBe(true);
        expect(view.deliveryDateRange).toEqual({ min: '2026-12-03', max: '2027-01-01' });
    });

    it('báo không được sửa khi đơn đang giao', () => {
        const view = service.buildAdminOrderDetail(detailRow({ status: 'SHIPPING' }) as never, [], [], NOW);

        expect(view.canEditDelivery).toBe(false);
    });
});

describe('sửa thông tin giao qua service', () => {
    it('thành công: truyền người thực hiện, địa chỉ, ngày, lý do và trả chi tiết mới', async () => {
        repository.changeOrderDelivery.mockResolvedValue({ status: 'OK' });
        repository.findAdminOrderDetail.mockResolvedValue({ order: detailRow(), items: [], history: [] });

        const view = await service.updateOrderDelivery(
            adminId,
            orderId,
            { address: { ...address, ward: undefined }, deliveryDate: '2026-12-06', reason: 'Khách đổi' },
            NOW,
        );

        expect(repository.changeOrderDelivery).toHaveBeenCalledWith(
            adminId,
            orderId,
            { address: { ...address, ward: null }, deliveryDate: '2026-12-06', reason: 'Khách đổi' },
            NOW,
        );
        expect(view.id).toBe(orderId);
    });

    it('chỉ đổi ngày thì không truyền địa chỉ', async () => {
        repository.changeOrderDelivery.mockResolvedValue({ status: 'OK' });
        repository.findAdminOrderDetail.mockResolvedValue({ order: detailRow(), items: [], history: [] });

        await service.updateOrderDelivery(adminId, orderId, { deliveryDate: '2026-12-06', reason: 'Đổi ngày' }, NOW);

        expect(repository.changeOrderDelivery).toHaveBeenCalledWith(
            adminId,
            orderId,
            { address: undefined, deliveryDate: '2026-12-06', reason: 'Đổi ngày' },
            NOW,
        );
    });

    it('đơn không tồn tại trả 404', async () => {
        repository.changeOrderDelivery.mockResolvedValue({ status: 'ORDER_NOT_FOUND' });

        const error = await rejection(service.updateOrderDelivery(adminId, orderId, { deliveryDate: '2026-12-06', reason: 'Đổi' }, NOW));

        expect(error).toMatchObject({ statusCode: 404, code: 'ORDER_NOT_FOUND' });
    });

    it('trạng thái không cho sửa trả 422 kèm trạng thái hiện tại', async () => {
        repository.changeOrderDelivery.mockResolvedValue({ status: 'NOT_EDITABLE', currentStatus: 'SHIPPING' });

        const error = await rejection(service.updateOrderDelivery(adminId, orderId, { deliveryDate: '2026-12-06', reason: 'Đổi' }, NOW));

        expect(error).toMatchObject({ statusCode: 422, code: 'ORDER_DELIVERY_NOT_EDITABLE' });
        expect(error.details).toEqual({ currentStatus: 'SHIPPING' });
    });

    it('ngày ngoài khoảng trả 422 kèm khoảng hợp lệ', async () => {
        repository.changeOrderDelivery.mockResolvedValue({
            status: 'INVALID_DELIVERY_DATE',
            minDeliveryDate: '2026-12-03',
            maxDeliveryDate: '2027-01-01',
        });

        const error = await rejection(service.updateOrderDelivery(adminId, orderId, { deliveryDate: '2026-12-01', reason: 'Đổi' }, NOW));

        expect(error).toMatchObject({ statusCode: 422, code: 'INVALID_DELIVERY_DATE' });
        expect(error.details).toEqual({ minDeliveryDate: '2026-12-03', maxDeliveryDate: '2027-01-01' });
    });

    it('không có gì thay đổi trả 422 NO_DELIVERY_CHANGES', async () => {
        repository.changeOrderDelivery.mockResolvedValue({ status: 'NO_CHANGES' });

        const error = await rejection(service.updateOrderDelivery(adminId, orderId, { deliveryDate: '2026-12-05', reason: 'Đổi' }, NOW));

        expect(error).toMatchObject({ statusCode: 422, code: 'NO_DELIVERY_CHANGES' });
    });
});

describe('route sửa thông tin giao', () => {
    const path = `/api/v1/admin/orders/${orderId}/delivery`;

    it('trả 401 khi chưa đăng nhập', async () => {
        const response = await request(app).patch(path);

        expect(response.status).toBe(401);
    });

    it('trả 403 khi là CUSTOMER', async () => {
        const token = signAccessToken({ sub: adminId, roles: ['CUSTOMER'] });
        const response = await request(app).patch(path).set('Authorization', `Bearer ${token}`).send({});

        expect(response.status).toBe(403);
        expect(repository.changeOrderDelivery).not.toHaveBeenCalled();
    });

    it('ADMIN gửi thiếu lý do bị từ chối 422 trước khi chạm DB', async () => {
        const token = signAccessToken({ sub: adminId, roles: ['ADMIN'] });
        const response = await request(app)
            .patch(path)
            .set('Authorization', `Bearer ${token}`)
            .send({ deliveryDate: '2026-12-06' });

        expect(response.status).toBe(422);
        expect(repository.changeOrderDelivery).not.toHaveBeenCalled();
    });

    it('ADMIN gửi hợp lệ nhận 200 và chi tiết đơn', async () => {
        repository.changeOrderDelivery.mockResolvedValue({ status: 'OK' });
        repository.findAdminOrderDetail.mockResolvedValue({ order: detailRow(), items: [], history: [] });
        const token = signAccessToken({ sub: adminId, roles: ['ADMIN'] });

        const response = await request(app)
            .patch(path)
            .set('Authorization', `Bearer ${token}`)
            .send({ deliveryDate: '2026-12-06', reason: 'Khách đổi lịch' });

        expect(response.status).toBe(200);
        expect(response.body.data.id).toBe(orderId);
        expect(repository.changeOrderDelivery).toHaveBeenCalledOnce();
    });
});

describe('khách không thấy dòng sửa thông tin giao trong lịch sử', () => {
    it('lọc dòng có trạng thái đầu bằng trạng thái cuối', () => {
        const view = buildOrderDetail(
            {
                id: orderId,
                orderNumber: 'BC-261202-7K3F',
                status: 'CONFIRMED',
                paymentStatus: 'UNPAID',
                paymentMethod: 'COD',
                subtotal: '350000.00',
                shippingFee: '30000.00',
                discountAmount: '0.00',
                totalAmount: '380000.00',
                deliveryDate: '2026-12-05',
                deliveryNote: null,
                shippingAddress: address,
                createdAt: '2026-12-01T03:00:00.000Z',
            } as never,
            [],
            [
                { fromStatus: null, toStatus: 'PENDING', reason: 'Khách đặt hàng', createdAt: '2026-12-01T03:00:00.000Z' },
                { fromStatus: 'PENDING', toStatus: 'CONFIRMED', reason: null, createdAt: '2026-12-01T04:00:00.000Z' },
                {
                    fromStatus: 'CONFIRMED',
                    toStatus: 'CONFIRMED',
                    reason: 'Sửa thông tin giao. Lý do nội bộ',
                    createdAt: '2026-12-01T05:00:00.000Z',
                },
            ],
            [],
        );

        expect(view.history).toHaveLength(2);
        expect(JSON.stringify(view.history)).not.toContain('nội bộ');
    });
});
