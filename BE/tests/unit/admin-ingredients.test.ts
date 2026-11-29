import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApiError } from '../../src/utils/api-error';

const database = vi.hoisted(() => ({ rows: [] as unknown[] }));
const repository = vi.hoisted(() => ({
    findIngredientPage: vi.fn(),
    findIngredientById: vi.fn(),
    insertIngredient: vi.fn(),
    updateIngredient: vi.fn(),
    findIngredientLedger: vi.fn(),
    receiveIngredient: vi.fn(),
    adjustIngredient: vi.fn(),
}));

vi.mock('../../src/modules/admin-ingredients/admin-ingredients.repository', () => repository);
vi.mock('../../src/configs/db', () => {
    const chain = {
        from: () => chain,
        where: () => chain,
        limit: () => Promise.resolve(database.rows),
    };
    return { db: { select: () => chain }, pool: { end: () => Promise.resolve() } };
});

const rules = await import('../../src/modules/admin-ingredients/admin-ingredients.rules');
const service = await import('../../src/modules/admin-ingredients/admin-ingredients.service');
const {
    adjustIngredientSchema,
    createIngredientSchema,
    ingredientListQuerySchema,
    receiveIngredientSchema,
    updateIngredientSchema,
} = await import('../../src/modules/admin-ingredients/admin-ingredients.schema');
const { signAccessToken } = await import('../../src/utils/jwt');
const { default: app } = await import('../../src/app');

const adminId = 'b75659a2-2a83-47a5-93ad-37ebfd2224cf';
const ingredientId = '7e1c6d1e-7b7f-4a3c-9f55-2b5cf3a1f777';

async function rejection(promise: Promise<unknown>): Promise<ApiError> {
    try {
        await promise;
    } catch (error) {
        return error as ApiError;
    }
    throw new Error('Mong đợi promise bị reject');
}

function ingredientRow(overrides: Record<string, unknown> = {}) {
    return {
        id: ingredientId,
        code: 'HONG-DO',
        name: 'Hồng đỏ',
        ingredientType: 'FLOWER',
        color: 'Đỏ',
        unit: 'cành',
        unitCost: '12000.00',
        isActive: true,
        onHandQty: '12.5',
        reservedQty: '2',
        createdAt: '2026-11-29T03:00:00.000Z',
        updatedAt: '2026-11-29T03:00:00.000Z',
        ...overrides,
    };
}

const validCreate = {
    code: 'HONG-DO',
    name: 'Hồng đỏ',
    ingredientType: 'FLOWER',
    unit: 'cành',
    unitCost: 12000,
};

beforeEach(() => {
    vi.clearAllMocks();
    database.rows = [{ id: adminId, status: 'ACTIVE' }];
});

describe('quy tắc số lượng nguyên liệu', () => {
    it('đổi qua lại đơn vị nghìn không sai số', () => {
        expect(rules.toThousandths('12.5')).toBe(12500);
        expect(rules.toThousandths(0.1 + 0.2)).toBe(300);
        expect(rules.fromThousandths(12500)).toBe('12.500');
        expect(rules.normalizeQuantity('0')).toBe('0.000');
        expect(rules.normalizeQuantity('7.25')).toBe('7.250');
    });

    it('tồn khả dụng không âm', () => {
        expect(rules.availableQuantity('12.5', '2')).toBe('10.500');
        expect(rules.availableQuantity('1', '5')).toBe('0.000');
    });

    it('chênh lệch kiểm kê giữ dấu và độ chính xác', () => {
        expect(rules.adjustmentDelta('12.5', 15)).toBe('2.500');
        expect(rules.adjustmentDelta('12.5', 10.25)).toBe('-2.250');
        expect(rules.adjustmentDelta('3', 3)).toBe('0.000');
    });

    it('tồn thực tế không được thấp hơn phần giữ chỗ', () => {
        expect(rules.canSetOnHandTo('2', 2)).toBe(true);
        expect(rules.canSetOnHandTo('2', 1.999)).toBe(false);
        expect(rules.canSetOnHandTo('0', 0)).toBe(true);
    });

    it('kiểm tra số chữ số thập phân', () => {
        expect(rules.hasAtMostDecimals(1.25, 2)).toBe(true);
        expect(rules.hasAtMostDecimals(1.255, 2)).toBe(false);
        expect(rules.hasAtMostDecimals(0.001, 3)).toBe(true);
        expect(rules.hasAtMostDecimals(0.0001, 3)).toBe(false);
    });
});

describe('validate dữ liệu nguyên liệu', () => {
    it('tạo nguyên liệu hợp lệ có mặc định đang hoạt động', () => {
        expect(createIngredientSchema.parse(validCreate)).toMatchObject({ isActive: true, code: 'HONG-DO' });
    });

    it('chuẩn hóa màu rỗng thành null', () => {
        expect(createIngredientSchema.parse({ ...validCreate, color: '  ' }).color).toBeNull();
    });

    it('từ chối loại lạ, mã sai, đơn giá âm và quá 2 chữ số thập phân', () => {
        expect(createIngredientSchema.safeParse({ ...validCreate, ingredientType: 'LA' }).success).toBe(false);
        expect(createIngredientSchema.safeParse({ ...validCreate, code: 'có dấu cách' }).success).toBe(false);
        expect(createIngredientSchema.safeParse({ ...validCreate, unitCost: -1 }).success).toBe(false);
        expect(createIngredientSchema.safeParse({ ...validCreate, unitCost: 1.234 }).success).toBe(false);
        expect(createIngredientSchema.safeParse({ ...validCreate, extra: 1 }).success).toBe(false);
    });

    it('sửa không cho đổi mã và cần ít nhất một trường', () => {
        expect(updateIngredientSchema.safeParse({}).success).toBe(false);
        expect(updateIngredientSchema.safeParse({ code: 'MOI' }).success).toBe(false);
        expect(updateIngredientSchema.safeParse({ unitCost: 15000 }).success).toBe(true);
        expect(updateIngredientSchema.safeParse({ isActive: false }).success).toBe(true);
    });

    it('nhập kho nhận số thập phân tối đa 3 chữ số và phải dương', () => {
        expect(receiveIngredientSchema.safeParse({ quantity: 2.5 }).success).toBe(true);
        expect(receiveIngredientSchema.safeParse({ quantity: 0.001 }).success).toBe(true);
        for (const quantity of [0, -1, 1.2345, '5', 1_000_000]) {
            expect(receiveIngredientSchema.safeParse({ quantity }).success).toBe(false);
        }
    });

    it('kiểm kê bắt buộc có lý do và cho phép về 0', () => {
        expect(adjustIngredientSchema.safeParse({ newOnHandQty: 0, note: 'Hết' }).success).toBe(true);
        expect(adjustIngredientSchema.safeParse({ newOnHandQty: 3 }).success).toBe(false);
        expect(adjustIngredientSchema.safeParse({ newOnHandQty: -1, note: 'x' }).success).toBe(false);
    });

    it('danh sách có mặc định 20 dòng và lọc theo loại', () => {
        expect(ingredientListQuerySchema.parse({})).toEqual({ page: 1, limit: 20 });
        expect(ingredientListQuerySchema.safeParse({ type: 'LA' }).success).toBe(false);
        expect(ingredientListQuerySchema.parse({ type: 'WRAPPING' }).type).toBe('WRAPPING');
    });
});

describe('danh sách và chi tiết nguyên liệu', () => {
    it('chuẩn hóa số lượng và tính tồn khả dụng', async () => {
        repository.findIngredientPage.mockResolvedValue({
            rows: [ingredientRow(), ingredientRow({ id: 'i2', onHandQty: '0', reservedQty: '0' })],
            total: 21,
        });

        const { items, meta } = await service.listIngredients({ page: 1, limit: 20 });

        expect(items[0]).toMatchObject({ onHandQty: '12.500', reservedQty: '2.000', availableQty: '10.500' });
        expect(items[1]).toMatchObject({ onHandQty: '0.000', availableQty: '0.000' });
        expect(meta).toMatchObject({ totalItems: 21, totalPages: 2, hasNextPage: true });
    });

    it('nguyên liệu không tồn tại trả 404', async () => {
        repository.findIngredientById.mockResolvedValue(null);

        const error = await rejection(service.getIngredient(ingredientId));

        expect(error).toMatchObject({ statusCode: 404, code: 'INGREDIENT_NOT_FOUND' });
    });

    it('sổ giao dịch chuẩn hóa số lượng và giữ đơn giá tại thời điểm', async () => {
        repository.findIngredientById.mockResolvedValue(ingredientRow());
        repository.findIngredientLedger.mockResolvedValue({
            rows: [
                {
                    id: 't1',
                    transactionType: 'IN',
                    quantityDelta: '5',
                    unitCostSnapshot: '12000.00',
                    note: 'Lô hoa mới',
                    createdAt: '2026-11-29T04:00:00.000Z',
                    createdByName: 'Admin',
                },
            ],
            total: 1,
        });

        const { entries } = await service.listLedger(ingredientId, { page: 1, limit: 20 });

        expect(entries[0]).toMatchObject({ quantityDelta: '5.000', unitCostSnapshot: '12000.00', createdByName: 'Admin' });
    });

    it('sổ giao dịch của nguyên liệu không tồn tại trả 404 và không truy vấn sổ', async () => {
        repository.findIngredientById.mockResolvedValue(null);

        const error = await rejection(service.listLedger(ingredientId, { page: 1, limit: 20 }));

        expect(error.code).toBe('INGREDIENT_NOT_FOUND');
        expect(repository.findIngredientLedger).not.toHaveBeenCalled();
    });
});

describe('tạo và sửa nguyên liệu', () => {
    it('tạo thành công trả nguyên liệu mới', async () => {
        repository.insertIngredient.mockResolvedValue(ingredientId);
        repository.findIngredientById.mockResolvedValue(ingredientRow());

        const view = await service.createIngredient(createIngredientSchema.parse(validCreate));

        expect(view).toMatchObject({ code: 'HONG-DO', onHandQty: '12.500' });
    });

    it('trùng mã trả 409', async () => {
        repository.insertIngredient.mockRejectedValue({ code: '23505', constraint: 'ingredients_code_key' });

        const error = await rejection(service.createIngredient(createIngredientSchema.parse(validCreate)));

        expect(error).toMatchObject({ statusCode: 409, code: 'INGREDIENT_CODE_EXISTS' });
    });

    it('lỗi khác được ném lại nguyên vẹn', async () => {
        const failure = new Error('mất kết nối');
        repository.insertIngredient.mockRejectedValue(failure);

        await expect(service.createIngredient(createIngredientSchema.parse(validCreate))).rejects.toBe(failure);
    });

    it('sửa nguyên liệu không tồn tại trả 404', async () => {
        repository.updateIngredient.mockResolvedValue(false);

        const error = await rejection(service.updateIngredient(ingredientId, { name: 'Mới' }));

        expect(error).toMatchObject({ statusCode: 404, code: 'INGREDIENT_NOT_FOUND' });
    });

    it('sửa thành công trả dữ liệu mới', async () => {
        repository.updateIngredient.mockResolvedValue(true);
        repository.findIngredientById.mockResolvedValue(ingredientRow({ isActive: false }));

        const view = await service.updateIngredient(ingredientId, { isActive: false });

        expect(view.isActive).toBe(false);
    });
});

describe('nhập kho và kiểm kê nguyên liệu', () => {
    beforeEach(() => {
        repository.findIngredientById.mockResolvedValue(ingredientRow({ onHandQty: '17.5' }));
    });

    it('nhập kho truyền người thực hiện, số lượng thập phân và ghi chú', async () => {
        repository.receiveIngredient.mockResolvedValue({ status: 'OK' });

        const view = await service.receiveIngredient(adminId, ingredientId, { quantity: 5, note: 'Lô mới' });

        expect(repository.receiveIngredient).toHaveBeenCalledWith(adminId, ingredientId, 5, 'Lô mới');
        expect(view.onHandQty).toBe('17.500');
    });

    it('nhập kho nguyên liệu không tồn tại trả 404', async () => {
        repository.receiveIngredient.mockResolvedValue({ status: 'INGREDIENT_NOT_FOUND' });

        const error = await rejection(service.receiveIngredient(adminId, ingredientId, { quantity: 1 }));

        expect(error.statusCode).toBe(404);
    });

    it('kiểm kê xuống dưới phần giữ chỗ trả 422 kèm reservedQty', async () => {
        repository.adjustIngredient.mockResolvedValue({ status: 'BELOW_RESERVED', reservedQty: '2.000' });

        const error = await rejection(service.adjustIngredient(adminId, ingredientId, { newOnHandQty: 1, note: 'x' }));

        expect(error).toMatchObject({ statusCode: 422, code: 'STOCK_BELOW_RESERVED' });
        expect(error.details).toEqual({ reservedQty: '2.000' });
    });

    it('kiểm kê không đổi số lượng trả 422', async () => {
        repository.adjustIngredient.mockResolvedValue({ status: 'NO_CHANGE' });

        const error = await rejection(service.adjustIngredient(adminId, ingredientId, { newOnHandQty: 17.5, note: 'x' }));

        expect(error).toMatchObject({ statusCode: 422, code: 'STOCK_NOT_CHANGED' });
    });

    it('kiểm kê thành công trả tồn mới', async () => {
        repository.adjustIngredient.mockResolvedValue({ status: 'OK' });

        const view = await service.adjustIngredient(adminId, ingredientId, { newOnHandQty: 17.5, note: 'Kiểm kê' });

        expect(repository.adjustIngredient).toHaveBeenCalledWith(adminId, ingredientId, 17.5, 'Kiểm kê');
        expect(view.onHandQty).toBe('17.500');
    });
});

describe('route nguyên liệu yêu cầu role ADMIN', () => {
    const base = '/api/v1/admin/inventory/ingredients';
    const routes = [
        ['get', base],
        ['post', base],
        ['get', `${base}/${ingredientId}`],
        ['patch', `${base}/${ingredientId}`],
        ['get', `${base}/${ingredientId}/transactions`],
        ['post', `${base}/${ingredientId}/receive`],
        ['post', `${base}/${ingredientId}/adjust`],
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

    it('ADMIN tạo nguyên liệu thiếu trường bị từ chối 422 trước khi chạm DB', async () => {
        const token = signAccessToken({ sub: adminId, roles: ['ADMIN'] });
        const response = await request(app).post(base).set('Authorization', `Bearer ${token}`).send({});

        expect(response.status).toBe(422);
        expect(repository.insertIngredient).not.toHaveBeenCalled();
    });

    it('ADMIN nhập kho số lượng sai bị từ chối 422', async () => {
        const token = signAccessToken({ sub: adminId, roles: ['ADMIN'] });
        const response = await request(app)
            .post(`${base}/${ingredientId}/receive`)
            .set('Authorization', `Bearer ${token}`)
            .send({ quantity: 0 });

        expect(response.status).toBe(422);
        expect(repository.receiveIngredient).not.toHaveBeenCalled();
    });
});
