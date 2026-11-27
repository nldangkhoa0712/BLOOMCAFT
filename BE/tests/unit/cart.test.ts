import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApiError } from '../../src/utils/api-error';

const repository = vi.hoisted(() => ({
    findCartLines: vi.fn(),
    addCartItem: vi.fn(),
    setCartItemQuantity: vi.fn(),
    removeCartItem: vi.fn(),
    clearCart: vi.fn(),
}));

vi.mock('../../src/modules/cart/cart.repository', () => repository);
vi.mock('../../src/configs/db', () => ({ db: {}, pool: { end: () => Promise.resolve() } }));

const service = await import('../../src/modules/cart/cart.service');
const rules = await import('../../src/modules/cart/cart.rules');
const { addCartItemSchema, updateCartItemSchema } = await import('../../src/modules/cart/cart.schema');
const { default: app } = await import('../../src/app');

const productId = '0e1c6d1e-7b7f-4a3c-9f55-2b5cf3a1f001';
const userId = 'b75659a2-2a83-47a5-93ad-37ebfd2224cf';

function line(overrides: Partial<Record<string, unknown>> = {}) {
    return {
        productId,
        name: 'Bó hồng pastel',
        slug: 'bo-hong-pastel',
        price: '350000.00',
        productActive: true,
        quantity: 2,
        onHandQty: 10,
        reservedQty: 3,
        imageUrl: 'https://example.com/a.jpg',
        imageAlt: null,
        ...overrides,
    };
}

async function rejection(promise: Promise<unknown>): Promise<ApiError> {
    try {
        await promise;
    } catch (error) {
        return error as ApiError;
    }
    throw new Error('Mong đợi promise bị reject');
}

beforeEach(() => {
    vi.clearAllMocks();
});

describe('quy tắc tồn kho giỏ hàng', () => {
    it('tồn khả dụng không âm và coi thiếu dòng tồn kho là 0', () => {
        expect(rules.availableQuantity(10, 3)).toBe(7);
        expect(rules.availableQuantity(2, 5)).toBe(0);
        expect(rules.availableQuantity(null, null)).toBe(0);
    });

    it('giới hạn mỗi dòng là min(20, tồn khả dụng)', () => {
        expect(rules.maxPurchasableQuantity(7)).toBe(7);
        expect(rules.maxPurchasableQuantity(500)).toBe(20);
        expect(rules.maxPurchasableQuantity(0)).toBe(0);
    });

    it('phân loại trạng thái dòng', () => {
        expect(rules.resolveLineStatus({ productActive: false, available: 9, quantity: 1 })).toBe('UNAVAILABLE');
        expect(rules.resolveLineStatus({ productActive: true, available: 0, quantity: 1 })).toBe('OUT_OF_STOCK');
        expect(rules.resolveLineStatus({ productActive: true, available: 3, quantity: 4 })).toBe(
            'INSUFFICIENT_STOCK',
        );
        expect(rules.resolveLineStatus({ productActive: true, available: 3, quantity: 3 })).toBe('OK');
    });
});

describe('buildCartView', () => {
    it('tính tạm tính, số lượng và dòng hợp lệ', () => {
        const view = service.buildCartView([line(), line({ productId: 'x', price: '120000.50', quantity: 1 })]);

        expect(view.subtotal).toBe('820000.50');
        expect(view.itemCount).toBe(3);
        expect(view.hasIssues).toBe(false);
        expect(view.items[0]).toMatchObject({
            lineTotal: '700000.00',
            availableQuantity: 7,
            maxQuantity: 7,
            status: 'OK',
        });
    });

    it('đánh dấu hasIssues khi có dòng hết hàng, thiếu hàng hoặc ngừng bán', () => {
        const view = service.buildCartView([
            line({ onHandQty: null, reservedQty: null }),
            line({ productId: 'b', quantity: 9 }),
            line({ productId: 'c', productActive: false }),
        ]);

        expect(view.items.map((item) => item.status)).toEqual(['OUT_OF_STOCK', 'INSUFFICIENT_STOCK', 'UNAVAILABLE']);
        expect(view.items[2]).toMatchObject({ availableQuantity: 0, maxQuantity: 0 });
        expect(view.hasIssues).toBe(true);
    });

    it('giỏ trống trả tạm tính 0', () => {
        expect(service.buildCartView([])).toEqual({ items: [], itemCount: 0, subtotal: '0.00', hasIssues: false });
    });
});

describe('thao tác giỏ hàng', () => {
    beforeEach(() => {
        repository.findCartLines.mockResolvedValue([line()]);
    });

    it('thêm sản phẩm thành công trả giỏ mới', async () => {
        repository.addCartItem.mockResolvedValue({ status: 'OK' });

        const view = await service.addItem(userId, productId, 2);

        expect(repository.addCartItem).toHaveBeenCalledWith(userId, productId, 2);
        expect(view.items).toHaveLength(1);
    });

    it.each([
        [{ status: 'PRODUCT_NOT_FOUND' }, 404, 'PRODUCT_NOT_FOUND'],
        [{ status: 'OUT_OF_STOCK' }, 422, 'OUT_OF_STOCK'],
        [{ status: 'QUANTITY_EXCEEDS_LIMIT', maxQuantity: 4 }, 422, 'QUANTITY_EXCEEDS_LIMIT'],
    ])('thêm sản phẩm lỗi %j', async (result, statusCode, code) => {
        repository.addCartItem.mockResolvedValue(result);

        const error = await rejection(service.addItem(userId, productId, 1));

        expect(error.statusCode).toBe(statusCode);
        expect(error.code).toBe(code);
    });

    it('lỗi vượt giới hạn kèm maxQuantity trong details', async () => {
        repository.addCartItem.mockResolvedValue({ status: 'QUANTITY_EXCEEDS_LIMIT', maxQuantity: 4 });

        const error = await rejection(service.addItem(userId, productId, 9));

        expect(error.details).toEqual({ maxQuantity: 4 });
    });

    it('đổi số lượng dòng không có trong giỏ trả 404', async () => {
        repository.setCartItemQuantity.mockResolvedValue({ status: 'CART_ITEM_NOT_FOUND' });

        const error = await rejection(service.setItemQuantity(userId, productId, 1));

        expect(error.statusCode).toBe(404);
        expect(error.code).toBe('CART_ITEM_NOT_FOUND');
    });

    it('đổi số lượng sản phẩm đã ngừng bán trả 422', async () => {
        repository.setCartItemQuantity.mockResolvedValue({ status: 'PRODUCT_UNAVAILABLE' });

        const error = await rejection(service.setItemQuantity(userId, productId, 1));

        expect(error.code).toBe('PRODUCT_UNAVAILABLE');
    });

    it('xóa dòng không tồn tại vẫn thành công', async () => {
        repository.removeCartItem.mockResolvedValue(false);

        await expect(service.removeItem(userId, productId)).resolves.toBeDefined();
    });

    it('xóa toàn bộ giỏ', async () => {
        repository.clearCart.mockResolvedValue(undefined);
        repository.findCartLines.mockResolvedValue([]);

        await expect(service.clearCart(userId)).resolves.toMatchObject({ itemCount: 0 });
    });
});

describe('validate dữ liệu giỏ hàng', () => {
    it('quantity mặc định 1 khi thêm', () => {
        expect(addCartItemSchema.parse({ productId }).quantity).toBe(1);
    });

    it.each([0, -1, 21, 1.5, '2'])('từ chối quantity %j', (quantity) => {
        expect(updateCartItemSchema.safeParse({ quantity }).success).toBe(false);
    });

    it('từ chối productId không phải UUID và field lạ', () => {
        expect(addCartItemSchema.safeParse({ productId: 'abc', quantity: 1 }).success).toBe(false);
        expect(addCartItemSchema.safeParse({ productId, quantity: 1, price: 1 }).success).toBe(false);
    });
});

describe('route giỏ hàng yêu cầu đăng nhập', () => {
    it.each([
        ['get', '/api/v1/cart'],
        ['delete', '/api/v1/cart'],
        ['post', '/api/v1/cart/items'],
        ['patch', `/api/v1/cart/items/${productId}`],
        ['delete', `/api/v1/cart/items/${productId}`],
    ] as const)('%s %s trả 401 khi chưa đăng nhập', async (method, path) => {
        const response = await request(app)[method](path);

        expect(response.status).toBe(401);
        expect(response.body.error.code).toBe('AUTHENTICATION_REQUIRED');
    });
});
