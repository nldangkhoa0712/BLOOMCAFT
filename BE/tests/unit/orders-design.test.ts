import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApiError } from '../../src/utils/api-error';

const designRepository = vi.hoisted(() => ({ findDesignQuote: vi.fn(), createDesignOrder: vi.fn() }));
const orderRepository = vi.hoisted(() => ({ findOrderDetail: vi.fn() }));

vi.mock('../../src/modules/orders/orders.design.repository', () => designRepository);
vi.mock('../../src/modules/orders/orders.repository', () => orderRepository);
vi.mock('../../src/modules/cart/cart.repository', () => ({}));
vi.mock('../../src/configs/db', () => ({ db: {}, pool: { end: () => Promise.resolve() } }));

const rules = await import('../../src/modules/orders/orders.design.rules');
const service = await import('../../src/modules/orders/orders.service');
const { createDesignOrderSchema } = await import('../../src/modules/orders/orders.schema');

const userId = 'b75659a2-2a83-47a5-93ad-37ebfd2224cf';
const designId = '9e1c6d1e-7b7f-4a3c-9f55-2b5cf3a1f999';
const versionId = '2e1c6d1e-7b7f-4a3c-9f55-2b5cf3a1f222';
const roseId = '7e1c6d1e-7b7f-4a3c-9f55-2b5cf3a1f777';
const paperId = '8e1c6d1e-7b7f-4a3c-9f55-2b5cf3a1f888';

const line = (overrides: Partial<import('../../src/modules/orders/orders.design.rules').DesignOrderLine> = {}) => ({
    ingredientId: roseId,
    code: 'HONG',
    name: 'Hồng pastel',
    unit: 'cành',
    active: true,
    quantity: '10.000',
    unitCostSnapshot: '10000.00',
    onHandQty: '50.000',
    reservedQty: '0.000',
    ...overrides,
});

async function rejection(promise: Promise<unknown>): Promise<ApiError> {
    try {
        await promise;
    } catch (error) {
        return error as ApiError;
    }
    throw new Error('Mong đợi promise bị reject');
}

beforeEach(() => vi.resetAllMocks());

describe('findIngredientIssues', () => {
    it('đủ tồn khả dụng thì không có vấn đề, tính cả phần đang giữ chỗ', () => {
        expect(rules.findIngredientIssues([line()])).toEqual([]);
        // 50 tồn, 45 đã giữ chỗ -> chỉ còn 5, cần 10
        expect(rules.findIngredientIssues([line({ reservedQty: '45.000' })])).toEqual([
            {
                ingredientId: roseId,
                name: 'Hồng pastel',
                unit: 'cành',
                requiredQuantity: '10.000',
                availableQuantity: '5.000',
                status: 'INSUFFICIENT',
            },
        ]);
    });

    it('nguyên liệu ngừng dùng thì không khả dụng dù còn tồn', () => {
        expect(rules.findIngredientIssues([line({ active: false })])[0]).toMatchObject({
            status: 'UNAVAILABLE',
            availableQuantity: '0.000',
        });
    });

    it('so sánh số lẻ đúng đến 3 chữ số thập phân', () => {
        const paper = line({ ingredientId: paperId, quantity: '2.500', onHandQty: '2.499' });
        expect(rules.findIngredientIssues([paper])).toHaveLength(1);
        expect(rules.findIngredientIssues([{ ...paper, onHandQty: '2.500' }])).toEqual([]);
    });
});

describe('quy tắc đặt mua thiết kế', () => {
    it('chỉ phương án đã chọn của thiết kế đã chốt mới đặt mua được', () => {
        expect(rules.isOrderableSelection('CONFIRMED', 'SELECTED')).toBe(true);
        expect(rules.isOrderableSelection('GENERATED', 'PROPOSED')).toBe(false);
        expect(rules.isOrderableSelection('CONFIRMED', 'REJECTED')).toBe(false);
    });

    it('bản chụp công thức đủ để chuẩn bị và đối soát, đọc lại được', () => {
        const snapshot = rules.buildRecipeSnapshot({
            designId,
            versionId,
            recipeId: 'r1',
            recipeCode: 'AI-261129-ABC234',
            recipeName: 'Bó hồng dịu dàng',
            materialCost: '100000.00',
            laborCost: '50000.00',
            sellingPrice: '212000.00',
            lines: [line()],
        });

        expect(snapshot).toMatchObject({ source: 'AI_DESIGN', recipeCode: 'AI-261129-ABC234', sellingPrice: '212000.00' });
        expect(service.readRecipeIngredients(snapshot)).toEqual([{ name: 'Hồng pastel', quantity: '10.000', unit: 'cành' }]);
        expect(service.readRecipeIngredients({ sku: 'x' })).toBeNull();
        expect(service.readRecipeIngredients(null)).toBeNull();
    });
});

describe('validate đầu vào đặt mua thiết kế', () => {
    const base = { designId, versionId, deliveryDate: '2026-12-10' };

    it('cần đúng một trong địa chỉ đã lưu hoặc địa chỉ mới, và chặn trường lạ', () => {
        expect(createDesignOrderSchema.safeParse({ ...base }).success).toBe(false);
        expect(createDesignOrderSchema.safeParse({ ...base, addressId: userId }).success).toBe(true);
        expect(createDesignOrderSchema.safeParse({ ...base, addressId: userId, totalAmount: 1 }).success).toBe(false);
        expect(createDesignOrderSchema.safeParse({ ...base, addressId: 'khong-phai-uuid' }).success).toBe(false);
    });
});

describe('createDesignOrder (service)', () => {
    const input = createDesignOrderSchema.parse({ designId, versionId, addressId: userId, deliveryDate: '2026-12-10' });
    const now = new Date('2026-11-29T03:00:00Z');

    it('từ chối ngày giao ngoài khoảng cho phép mà không chạm tới DB', async () => {
        const error = await rejection(service.createDesignOrder(userId, { ...input, deliveryDate: '2027-06-01' }, now));

        expect(error).toMatchObject({ statusCode: 422, code: 'INVALID_DELIVERY_DATE' });
        expect(designRepository.createDesignOrder).not.toHaveBeenCalled();
    });

    it.each([
        [{ status: 'DESIGN_NOT_FOUND' }, 404, 'DESIGN_NOT_FOUND'],
        [{ status: 'VERSION_NOT_FOUND' }, 404, 'VERSION_NOT_FOUND'],
        [{ status: 'NOT_SELECTED' }, 409, 'VERSION_NOT_SELECTED'],
        [{ status: 'ADDRESS_NOT_FOUND' }, 404, 'ADDRESS_NOT_FOUND'],
        [{ status: 'ALREADY_ORDERED', orderId: 'o1', orderNumber: 'BC-1' }, 409, 'DESIGN_ALREADY_ORDERED'],
        [{ status: 'INGREDIENT_ISSUES', issues: [] }, 409, 'INSUFFICIENT_INGREDIENTS'],
        [{ status: 'ORDER_NUMBER_EXHAUSTED' }, 503, 'ORDER_NUMBER_UNAVAILABLE'],
    ])('map kết quả %j sang lỗi rõ ràng', async (result, statusCode, code) => {
        designRepository.createDesignOrder.mockResolvedValue(result);

        expect(await rejection(service.createDesignOrder(userId, input, now))).toMatchObject({ statusCode, code });
    });

    it('chuyển danh sách nguyên liệu thiếu vào details để FE hiển thị', async () => {
        const issues = rules.findIngredientIssues([line({ onHandQty: '3.000' })]);
        designRepository.createDesignOrder.mockResolvedValue({ status: 'INGREDIENT_ISSUES', issues });

        const error = await rejection(service.createDesignOrder(userId, input, now));

        expect(error.details).toEqual({ issues });
    });
});

describe('getDesignQuote', () => {
    const data = {
        designId,
        versionId,
        recipeName: 'Bó hồng dịu dàng',
        price: '212000.00',
        lines: [line(), line({ ingredientId: paperId, name: 'Giấy gói', unit: 'tờ', quantity: '2.500' })],
        existingOrder: null,
    };

    it('giá là giá khách đã thấy, phí ship tính như đơn thường', async () => {
        designRepository.findDesignQuote.mockResolvedValue({ status: 'OK', data, issues: [] });

        const quote = await service.getDesignQuote(userId, { designId, versionId }, new Date('2026-11-29T03:00:00Z'));

        expect(quote).toMatchObject({
            price: '212000.00',
            subtotal: '212000.00',
            shippingFee: '30000.00',
            totalAmount: '242000.00',
            hasIssues: false,
            minDeliveryDate: '2026-11-30',
        });
        expect(quote.ingredients).toEqual([
            { name: 'Hồng pastel', quantity: '10.000', unit: 'cành' },
            { name: 'Giấy gói', quantity: '2.500', unit: 'tờ' },
        ]);
    });

    it('miễn phí ship từ 500.000đ và đánh dấu có vấn đề khi đã đặt rồi', async () => {
        designRepository.findDesignQuote.mockResolvedValue({
            status: 'OK',
            data: { ...data, price: '600000.00', existingOrder: { id: 'o1', orderNumber: 'BC-1' } },
            issues: [],
        });

        const quote = await service.getDesignQuote(userId, { designId, versionId });

        expect(quote.shippingFee).toBe('0.00');
        expect(quote.hasIssues).toBe(true);
    });

    it('chưa chốt phương án thì báo 409', async () => {
        designRepository.findDesignQuote.mockResolvedValue({ status: 'NOT_SELECTED' });

        expect(await rejection(service.getDesignQuote(userId, { designId, versionId }))).toMatchObject({
            statusCode: 409,
            code: 'VERSION_NOT_SELECTED',
        });
    });
});
