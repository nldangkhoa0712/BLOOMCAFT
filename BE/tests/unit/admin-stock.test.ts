import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApiError } from '../../src/utils/api-error';

const database = vi.hoisted(() => ({ rows: [] as unknown[] }));
const repository = vi.hoisted(() => ({
    findStockPage: vi.fn(),
    findStockOfProduct: vi.fn(),
    findLedger: vi.fn(),
    receiveStock: vi.fn(),
    adjustStock: vi.fn(),
}));

vi.mock('../../src/modules/admin-stock/admin-stock.repository', () => repository);
vi.mock('../../src/configs/db', () => {
    const chain = {
        from: () => chain,
        where: () => chain,
        limit: () => Promise.resolve(database.rows),
    };
    return { db: { select: () => chain }, pool: { end: () => Promise.resolve() } };
});

const rules = await import('../../src/modules/admin-stock/admin-stock.rules');
const service = await import('../../src/modules/admin-stock/admin-stock.service');
const { adjustStockSchema, receiveStockSchema, stockLedgerQuerySchema, stockListQuerySchema } = await import(
    '../../src/modules/admin-stock/admin-stock.schema'
);
const { signAccessToken } = await import('../../src/utils/jwt');
const { default: app } = await import('../../src/app');

const adminId = 'b75659a2-2a83-47a5-93ad-37ebfd2224cf';
const productId = '0e1c6d1e-7b7f-4a3c-9f55-2b5cf3a1f001';

async function rejection(promise: Promise<unknown>): Promise<ApiError> {
    try {
        await promise;
    } catch (error) {
        return error as ApiError;
    }
    throw new Error('Mong đợi promise bị reject');
}

function stockRow(overrides: Record<string, unknown> = {}) {
    return {
        productId,
        sku: 'BH-001',
        name: 'Bó hồng pastel',
        slug: 'bo-hong-pastel',
        status: 'ACTIVE',
        onHandQty: 10,
        reservedQty: 3,
        imageUrl: null,
        imageAlt: null,
        ...overrides,
    };
}

beforeEach(() => {
    vi.clearAllMocks();
    database.rows = [{ id: adminId, status: 'ACTIVE' }];
});

describe('quy tắc tồn kho thành phẩm', () => {
    it('chênh lệch kiểm kê dương, âm hoặc bằng 0', () => {
        expect(rules.adjustmentDelta(10, 15)).toBe(5);
        expect(rules.adjustmentDelta(10, 4)).toBe(-6);
        expect(rules.adjustmentDelta(10, 10)).toBe(0);
    });

    it('tồn thực tế không được thấp hơn phần đang giữ chỗ', () => {
        expect(rules.canSetOnHandTo(3, 3)).toBe(true);
        expect(rules.canSetOnHandTo(3, 2)).toBe(false);
        expect(rules.canSetOnHandTo(0, 0)).toBe(true);
        expect(rules.canSetOnHandTo(0, 1.5)).toBe(false);
    });

    it('tồn khả dụng không âm và coi thiếu dòng tồn là 0', () => {
        expect(rules.availableQuantity(10, 3)).toBe(7);
        expect(rules.availableQuantity(2, 5)).toBe(0);
        expect(rules.availableQuantity(null, null)).toBe(0);
    });
});

describe('validate dữ liệu tồn kho thành phẩm', () => {
    it('nhập kho cần số nguyên dương trong giới hạn', () => {
        expect(receiveStockSchema.safeParse({ quantity: 5 }).success).toBe(true);
        expect(receiveStockSchema.safeParse({ quantity: 5, note: 'Lô hoa sáng 29/11' }).success).toBe(true);
        for (const quantity of [0, -1, 1.5, '5', 1_000_001]) {
            expect(receiveStockSchema.safeParse({ quantity }).success).toBe(false);
        }
    });

    it('kiểm kê bắt buộc có lý do và cho phép về 0', () => {
        expect(adjustStockSchema.safeParse({ newOnHandQty: 0, note: 'Hết hàng thực tế' }).success).toBe(true);
        expect(adjustStockSchema.safeParse({ newOnHandQty: 5 }).success).toBe(false);
        expect(adjustStockSchema.safeParse({ newOnHandQty: 5, note: '   ' }).success).toBe(false);
        expect(adjustStockSchema.safeParse({ newOnHandQty: -1, note: 'x' }).success).toBe(false);
        expect(adjustStockSchema.safeParse({ newOnHandQty: 1.2, note: 'x' }).success).toBe(false);
    });

    it('từ chối field lạ', () => {
        expect(receiveStockSchema.safeParse({ quantity: 1, reservedQty: 9 }).success).toBe(false);
        expect(adjustStockSchema.safeParse({ newOnHandQty: 1, note: 'x', reservedQty: 0 }).success).toBe(false);
    });

    it('danh sách có mặc định 20 dòng và bộ lọc tồn', () => {
        expect(stockListQuerySchema.parse({})).toEqual({ page: 1, limit: 20 });
        expect(stockListQuerySchema.parse({ stock: 'OUT', search: ' hồng ' })).toMatchObject({
            stock: 'OUT',
            search: 'hồng',
        });
        expect(stockListQuerySchema.safeParse({ stock: 'LOW' }).success).toBe(false);
        expect(stockLedgerQuerySchema.safeParse({ limit: '101' }).success).toBe(false);
    });
});

describe('danh sách và chi tiết tồn kho', () => {
    it('tính tồn khả dụng và phân trang', async () => {
        repository.findStockPage.mockResolvedValue({
            rows: [stockRow(), stockRow({ productId: 'p2', onHandQty: 0, reservedQty: 0 })],
            total: 45,
        });

        const { items, meta } = await service.listStock({ page: 2, limit: 20 });

        expect(items.map((item) => item.availableQty)).toEqual([7, 0]);
        expect(items[0]).toMatchObject({ onHandQty: 10, reservedQty: 3, image: null });
        expect(meta).toMatchObject({ totalItems: 45, totalPages: 3, hasNextPage: true, hasPreviousPage: true });
    });

    it('sản phẩm không tồn tại trả 404', async () => {
        repository.findStockOfProduct.mockResolvedValue(null);

        const error = await rejection(service.getStock(productId));

        expect(error).toMatchObject({ statusCode: 404, code: 'PRODUCT_NOT_FOUND' });
    });

    it('sổ giao dịch trả số nguyên, người thực hiện và mã đơn liên quan', async () => {
        repository.findStockOfProduct.mockResolvedValue(stockRow());
        repository.findLedger.mockResolvedValue({
            rows: [
                {
                    id: 't1',
                    transactionType: 'OUT',
                    quantityDelta: '-2.000',
                    note: 'Xuất kho giao đơn BC-261129-7K3F',
                    referenceType: 'ORDER',
                    orderNumber: 'BC-261129-7K3F',
                    createdAt: '2026-11-29T05:00:00.000Z',
                    createdByName: 'Admin',
                },
                {
                    id: 't2',
                    transactionType: 'IN',
                    quantityDelta: '10.000',
                    note: null,
                    referenceType: 'MANUAL',
                    orderNumber: null,
                    createdAt: '2026-11-29T04:00:00.000Z',
                    createdByName: null,
                },
            ],
            total: 2,
        });

        const { entries, meta } = await service.listLedger(productId, { page: 1, limit: 20 });

        expect(entries.map((entry) => entry.quantityDelta)).toEqual([-2, 10]);
        expect(entries[0]).toMatchObject({ orderNumber: 'BC-261129-7K3F', createdByName: 'Admin' });
        expect(meta).toMatchObject({ totalItems: 2, totalPages: 1 });
    });

    it('sổ giao dịch của sản phẩm không tồn tại trả 404 và không truy vấn sổ', async () => {
        repository.findStockOfProduct.mockResolvedValue(null);

        const error = await rejection(service.listLedger(productId, { page: 1, limit: 20 }));

        expect(error.code).toBe('PRODUCT_NOT_FOUND');
        expect(repository.findLedger).not.toHaveBeenCalled();
    });
});

describe('nhập kho và kiểm kê', () => {
    beforeEach(() => {
        repository.findStockOfProduct.mockResolvedValue(stockRow({ onHandQty: 15 }));
    });

    it('nhập kho truyền người thực hiện và ghi chú, trả tồn mới', async () => {
        repository.receiveStock.mockResolvedValue({ status: 'OK' });

        const view = await service.receiveStock(adminId, productId, { quantity: 5, note: 'Lô mới' });

        expect(repository.receiveStock).toHaveBeenCalledWith(adminId, productId, 5, 'Lô mới');
        expect(view.onHandQty).toBe(15);
    });

    it('nhập kho không có ghi chú truyền null', async () => {
        repository.receiveStock.mockResolvedValue({ status: 'OK' });

        await service.receiveStock(adminId, productId, { quantity: 1 });

        expect(repository.receiveStock).toHaveBeenCalledWith(adminId, productId, 1, null);
    });

    it('nhập kho cho sản phẩm không tồn tại trả 404', async () => {
        repository.receiveStock.mockResolvedValue({ status: 'PRODUCT_NOT_FOUND' });

        const error = await rejection(service.receiveStock(adminId, productId, { quantity: 1 }));

        expect(error).toMatchObject({ statusCode: 404, code: 'PRODUCT_NOT_FOUND' });
    });

    it('kiểm kê thành công trả tồn mới', async () => {
        repository.adjustStock.mockResolvedValue({ status: 'OK' });

        await service.adjustStock(adminId, productId, { newOnHandQty: 15, note: 'Kiểm kê cuối ngày' });

        expect(repository.adjustStock).toHaveBeenCalledWith(adminId, productId, 15, 'Kiểm kê cuối ngày');
    });

    it('kiểm kê xuống dưới phần giữ chỗ trả 422 kèm reservedQty', async () => {
        repository.adjustStock.mockResolvedValue({ status: 'BELOW_RESERVED', reservedQty: 3 });

        const error = await rejection(service.adjustStock(adminId, productId, { newOnHandQty: 1, note: 'x' }));

        expect(error).toMatchObject({ statusCode: 422, code: 'STOCK_BELOW_RESERVED' });
        expect(error.details).toEqual({ reservedQty: 3 });
    });

    it('kiểm kê không đổi số lượng trả 422', async () => {
        repository.adjustStock.mockResolvedValue({ status: 'NO_CHANGE' });

        const error = await rejection(service.adjustStock(adminId, productId, { newOnHandQty: 10, note: 'x' }));

        expect(error).toMatchObject({ statusCode: 422, code: 'STOCK_NOT_CHANGED' });
    });

    it('kiểm kê sản phẩm không tồn tại trả 404', async () => {
        repository.adjustStock.mockResolvedValue({ status: 'PRODUCT_NOT_FOUND' });

        const error = await rejection(service.adjustStock(adminId, productId, { newOnHandQty: 1, note: 'x' }));

        expect(error.statusCode).toBe(404);
    });
});

describe('route tồn kho thành phẩm yêu cầu role ADMIN', () => {
    const routes = [
        ['get', '/api/v1/admin/inventory/products'],
        ['get', `/api/v1/admin/inventory/products/${productId}`],
        ['get', `/api/v1/admin/inventory/products/${productId}/transactions`],
        ['post', `/api/v1/admin/inventory/products/${productId}/receive`],
        ['post', `/api/v1/admin/inventory/products/${productId}/adjust`],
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

    it('ADMIN gửi số lượng nhập không hợp lệ bị từ chối 422 trước khi chạm DB', async () => {
        const token = signAccessToken({ sub: adminId, roles: ['ADMIN'] });
        const response = await request(app)
            .post(`/api/v1/admin/inventory/products/${productId}/receive`)
            .set('Authorization', `Bearer ${token}`)
            .send({ quantity: -3 });

        expect(response.status).toBe(422);
        expect(repository.receiveStock).not.toHaveBeenCalled();
    });

    it('ADMIN kiểm kê thiếu lý do bị từ chối 422', async () => {
        const token = signAccessToken({ sub: adminId, roles: ['ADMIN'] });
        const response = await request(app)
            .post(`/api/v1/admin/inventory/products/${productId}/adjust`)
            .set('Authorization', `Bearer ${token}`)
            .send({ newOnHandQty: 5 });

        expect(response.status).toBe(422);
        expect(repository.adjustStock).not.toHaveBeenCalled();
    });

    it('ADMIN gửi productId không phải UUID bị từ chối 422', async () => {
        const token = signAccessToken({ sub: adminId, roles: ['ADMIN'] });
        const response = await request(app)
            .get('/api/v1/admin/inventory/products/khong-phai-uuid')
            .set('Authorization', `Bearer ${token}`);

        expect(response.status).toBe(422);
    });
});
