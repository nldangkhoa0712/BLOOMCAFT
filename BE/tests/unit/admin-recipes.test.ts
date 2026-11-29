import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApiError } from '../../src/utils/api-error';

const database = vi.hoisted(() => ({ rows: [] as unknown[] }));
const repository = vi.hoisted(() => ({
    findRecipesPage: vi.fn(),
    findRecipeDetail: vi.fn(),
    createRecipe: vi.fn(),
    updateRecipe: vi.fn(),
    deleteRecipe: vi.fn(),
    setRecipeProducts: vi.fn(),
}));

vi.mock('../../src/modules/admin-recipes/admin-recipes.repository', () => repository);
vi.mock('../../src/configs/db', () => {
    const chain = {
        from: () => chain,
        where: () => chain,
        limit: () => Promise.resolve(database.rows),
    };
    return { db: { select: () => chain }, pool: { end: () => Promise.resolve() } };
});

const rules = await import('../../src/modules/admin-recipes/admin-recipes.rules');
const service = await import('../../src/modules/admin-recipes/admin-recipes.service');
const { createRecipeSchema, recipeListQuerySchema, setRecipeProductsSchema, updateRecipeSchema } = await import(
    '../../src/modules/admin-recipes/admin-recipes.schema'
);
const { signAccessToken } = await import('../../src/utils/jwt');
const { default: app } = await import('../../src/app');

const adminId = 'b75659a2-2a83-47a5-93ad-37ebfd2224cf';
const recipeId = '9e1c6d1e-7b7f-4a3c-9f55-2b5cf3a1f999';
const ingredientA = '7e1c6d1e-7b7f-4a3c-9f55-2b5cf3a1f777';
const ingredientB = '8e1c6d1e-7b7f-4a3c-9f55-2b5cf3a1f888';
const productId = '0e1c6d1e-7b7f-4a3c-9f55-2b5cf3a1f001';

async function rejection(promise: Promise<unknown>): Promise<ApiError> {
    try {
        await promise;
    } catch (error) {
        return error as ApiError;
    }
    throw new Error('Mong đợi promise bị reject');
}

function recipeRow(overrides: Record<string, unknown> = {}) {
    return {
        id: recipeId,
        recipeCode: 'BH-HONG-PASTEL',
        name: 'Bó hồng pastel',
        recipeSource: 'STANDARD',
        materialCost: '182000.00',
        laborCost: '50000.00',
        sellingPrice: '350000.00',
        isFeasible: true,
        createdAt: '2026-11-29T03:00:00.000Z',
        ...overrides,
    };
}

function itemRow(overrides: Record<string, unknown> = {}) {
    return {
        ingredientId: ingredientA,
        code: 'HONG-DO',
        name: 'Hồng đỏ',
        ingredientType: 'FLOWER',
        unit: 'cành',
        active: true,
        quantity: '10.000',
        unitCostSnapshot: '12000.00',
        currentUnitCost: '12000.00',
        isSubstitution: false,
        availableQty: '25.000',
        ...overrides,
    };
}

const validCreate = {
    recipeCode: 'BH-HONG-PASTEL',
    name: 'Bó hồng pastel',
    laborCost: 50000,
    sellingPrice: 350000,
    items: [{ ingredientId: ingredientA, quantity: 10 }],
};

beforeEach(() => {
    vi.clearAllMocks();
    database.rows = [{ id: adminId, status: 'ACTIVE' }];
});

describe('quy tắc chi phí công thức', () => {
    it('chi phí một dòng làm tròn đến đơn vị nhỏ nhất', () => {
        expect(rules.lineCostMinor(10, '12000.00')).toBe(12_000_000);
        expect(rules.lineCostMinor('0.5', '12000.00')).toBe(600_000);
        expect(rules.lineCostMinor(0.333, '1000.00')).toBe(33_300);
    });

    it('tổng chi phí nguyên liệu là chuỗi 2 chữ số thập phân', () => {
        expect(
            rules.computeMaterialCost([
                { quantity: 10, unitCost: '12000.00' },
                { quantity: 2.5, unitCost: '4000.00' },
                { quantity: '1', unitCost: '5000.50' },
            ]),
        ).toBe('135000.50');
        expect(rules.computeMaterialCost([])).toBe('0.00');
    });

    it('không sai số số thực khi cộng nhiều dòng lẻ', () => {
        const lines = Array.from({ length: 10 }, () => ({ quantity: 0.1, unitCost: '0.30' }));

        expect(rules.computeMaterialCost(lines)).toBe('0.30');
    });
});

describe('khả năng làm được', () => {
    it('làm được khi mọi nguyên liệu đủ tồn và còn dùng', () => {
        expect(
            rules.isFeasible([
                { quantity: 10, availableQty: '10.000', active: true },
                { quantity: '2.5', availableQty: 3, active: true },
            ]),
        ).toBe(true);
    });

    it('không làm được khi thiếu tồn hoặc nguyên liệu ngừng dùng', () => {
        expect(rules.isFeasible([{ quantity: 10, availableQty: '9.999', active: true }])).toBe(false);
        expect(rules.isFeasible([{ quantity: 1, availableQty: '100', active: false }])).toBe(false);
    });

    it('công thức rỗng coi là làm được (không có gì thiếu)', () => {
        expect(rules.isFeasible([])).toBe(true);
    });

    it('chỉ công thức STANDARD sửa được', () => {
        expect(rules.isEditableSource('STANDARD')).toBe(true);
        expect(rules.isEditableSource('AI_CUSTOM')).toBe(false);
    });
});

describe('validate dữ liệu công thức', () => {
    it('chấp nhận công thức hợp lệ và mặc định isSubstitution = false', () => {
        const parsed = createRecipeSchema.parse(validCreate);

        expect(parsed.items[0]).toMatchObject({ ingredientId: ingredientA, isSubstitution: false });
    });

    it('cần ít nhất một nguyên liệu, tối đa 30 và không trùng', () => {
        expect(createRecipeSchema.safeParse({ ...validCreate, items: [] }).success).toBe(false);
        expect(
            createRecipeSchema.safeParse({
                ...validCreate,
                items: [
                    { ingredientId: ingredientA, quantity: 1 },
                    { ingredientId: ingredientA, quantity: 2 },
                ],
            }).success,
        ).toBe(false);

        const many = Array.from({ length: 31 }, (_, index) => ({
            ingredientId: `00000000-0000-4000-8000-${String(index).padStart(12, '0')}`,
            quantity: 1,
        }));
        expect(createRecipeSchema.safeParse({ ...validCreate, items: many }).success).toBe(false);
    });

    it.each([0, -1, 1.2345, '5', 1_000_000])('từ chối số lượng %j', (quantity) => {
        expect(
            createRecipeSchema.safeParse({ ...validCreate, items: [{ ingredientId: ingredientA, quantity }] }).success,
        ).toBe(false);
    });

    it('từ chối tiền âm hoặc quá 2 chữ số thập phân và mã sai', () => {
        expect(createRecipeSchema.safeParse({ ...validCreate, laborCost: -1 }).success).toBe(false);
        expect(createRecipeSchema.safeParse({ ...validCreate, sellingPrice: 1.234 }).success).toBe(false);
        expect(createRecipeSchema.safeParse({ ...validCreate, recipeCode: 'có dấu cách' }).success).toBe(false);
        expect(createRecipeSchema.safeParse({ ...validCreate, materialCost: 1 }).success).toBe(false);
    });

    it('không cho client gửi chi phí nguyên liệu hay nguồn công thức', () => {
        expect(createRecipeSchema.safeParse({ ...validCreate, materialCost: 1 }).success).toBe(false);
        expect(createRecipeSchema.safeParse({ ...validCreate, recipeSource: 'AI_CUSTOM' }).success).toBe(false);
        expect(createRecipeSchema.safeParse({ ...validCreate, isFeasible: true }).success).toBe(false);
    });

    it('sửa không đổi được mã và cần ít nhất một trường', () => {
        expect(updateRecipeSchema.safeParse({}).success).toBe(false);
        expect(updateRecipeSchema.safeParse({ recipeCode: 'MOI' }).success).toBe(false);
        expect(updateRecipeSchema.safeParse({ name: 'Tên mới' }).success).toBe(true);
        expect(updateRecipeSchema.safeParse({ items: [] }).success).toBe(false);
    });

    it('gán sản phẩm: không trùng và mặc định isDefault = false', () => {
        expect(setRecipeProductsSchema.parse({ products: [{ productId }] }).products[0]!.isDefault).toBe(false);
        expect(setRecipeProductsSchema.safeParse({ products: [] }).success).toBe(true);
        expect(
            setRecipeProductsSchema.safeParse({ products: [{ productId }, { productId, isDefault: true }] }).success,
        ).toBe(false);
    });

    it('danh sách có mặc định 20 dòng và lọc theo nguồn', () => {
        expect(recipeListQuerySchema.parse({})).toEqual({ page: 1, limit: 20 });
        expect(recipeListQuerySchema.parse({ source: 'AI_CUSTOM' }).source).toBe('AI_CUSTOM');
        expect(recipeListQuerySchema.safeParse({ source: 'LA' }).success).toBe(false);
    });
});

describe('danh sách công thức', () => {
    it('ghép số nguyên liệu, số sản phẩm và phân trang', async () => {
        repository.findRecipesPage.mockResolvedValue({
            rows: [{ ...recipeRow(), itemCount: 4, productCount: 2 }],
            total: 21,
        });

        const { recipes, meta } = await service.listRecipes({ page: 1, limit: 20 });

        expect(recipes[0]).toMatchObject({ itemCount: 4, productCount: 2, recipeCode: 'BH-HONG-PASTEL' });
        expect(meta).toMatchObject({ totalItems: 21, totalPages: 2, hasNextPage: true });
    });
});

describe('chi tiết công thức', () => {
    it('tính làm được ngay và từng dòng đủ tồn', async () => {
        repository.findRecipeDetail.mockResolvedValue({
            recipe: recipeRow(),
            items: [
                itemRow(),
                itemRow({ ingredientId: ingredientB, name: 'Giấy kraft', quantity: '3.000', availableQty: '1.000' }),
            ],
            products: [{ productId, sku: 'BH-001', name: 'Bó hồng pastel', status: 'ACTIVE', isDefault: true }],
        });

        const view = await service.getRecipe(recipeId);

        expect(view.items.map((item) => item.enough)).toEqual([true, false]);
        expect(view.feasibleNow).toBe(false);
        expect(view.editable).toBe(true);
        expect(view.products[0]).toMatchObject({ isDefault: true });
    });

    it('nguyên liệu ngừng dùng thì dòng đó không đủ', async () => {
        repository.findRecipeDetail.mockResolvedValue({
            recipe: recipeRow(),
            items: [itemRow({ active: false })],
            products: [],
        });

        const view = await service.getRecipe(recipeId);

        expect(view.items[0]!.enough).toBe(false);
        expect(view.feasibleNow).toBe(false);
    });

    it('công thức AI chỉ để xem', async () => {
        repository.findRecipeDetail.mockResolvedValue({
            recipe: recipeRow({ recipeSource: 'AI_CUSTOM' }),
            items: [itemRow()],
            products: [],
        });

        const view = await service.getRecipe(recipeId);

        expect(view.editable).toBe(false);
    });

    it('không tồn tại trả 404', async () => {
        repository.findRecipeDetail.mockResolvedValue(null);

        const error = await rejection(service.getRecipe(recipeId));

        expect(error).toMatchObject({ statusCode: 404, code: 'RECIPE_NOT_FOUND' });
    });
});

describe('tạo công thức', () => {
    beforeEach(() => {
        repository.findRecipeDetail.mockResolvedValue({ recipe: recipeRow(), items: [itemRow()], products: [] });
    });

    it('thành công trả chi tiết công thức mới', async () => {
        repository.createRecipe.mockResolvedValue({ status: 'OK', recipeId });

        const view = await service.createRecipe(createRecipeSchema.parse(validCreate));

        expect(view).toMatchObject({ recipeCode: 'BH-HONG-PASTEL', recipeSource: 'STANDARD' });
    });

    it.each([
        [{ status: 'INGREDIENT_NOT_FOUND', ingredientIds: [ingredientA] }, 'INGREDIENT_NOT_FOUND'],
        [{ status: 'INGREDIENT_INACTIVE', ingredientIds: [ingredientA] }, 'INGREDIENT_INACTIVE'],
    ])('lỗi nguyên liệu %j', async (result, code) => {
        repository.createRecipe.mockResolvedValue(result);

        const error = await rejection(service.createRecipe(createRecipeSchema.parse(validCreate)));

        expect(error).toMatchObject({ statusCode: 422, code });
        expect(error.details).toEqual({ ingredientIds: [ingredientA] });
    });

    it('trùng mã trả 409', async () => {
        repository.createRecipe.mockRejectedValue({ code: '23505', constraint: 'bouquet_recipes_recipe_code_key' });

        const error = await rejection(service.createRecipe(createRecipeSchema.parse(validCreate)));

        expect(error).toMatchObject({ statusCode: 409, code: 'RECIPE_CODE_EXISTS' });
    });

    it('lỗi khác được ném lại nguyên vẹn', async () => {
        const failure = new Error('mất kết nối');
        repository.createRecipe.mockRejectedValue(failure);

        await expect(service.createRecipe(createRecipeSchema.parse(validCreate))).rejects.toBe(failure);
    });
});

describe('sửa và xóa công thức', () => {
    beforeEach(() => {
        repository.findRecipeDetail.mockResolvedValue({ recipe: recipeRow(), items: [itemRow()], products: [] });
    });

    it('sửa thành công trả chi tiết mới', async () => {
        repository.updateRecipe.mockResolvedValue({ status: 'OK' });

        const view = await service.updateRecipe(recipeId, { name: 'Tên mới' });

        expect(repository.updateRecipe).toHaveBeenCalledWith(recipeId, { name: 'Tên mới' });
        expect(view.id).toBe(recipeId);
    });

    it.each([
        [{ status: 'RECIPE_NOT_FOUND' }, 404, 'RECIPE_NOT_FOUND'],
        [{ status: 'RECIPE_READ_ONLY' }, 422, 'RECIPE_READ_ONLY'],
        [{ status: 'INGREDIENT_INACTIVE', ingredientIds: ['x'] }, 422, 'INGREDIENT_INACTIVE'],
    ])('kết quả sửa %j', async (result, statusCode, code) => {
        repository.updateRecipe.mockResolvedValue(result);

        const error = await rejection(service.updateRecipe(recipeId, { name: 'x' }));

        expect(error).toMatchObject({ statusCode, code });
    });

    it('xóa thành công', async () => {
        repository.deleteRecipe.mockResolvedValue({ status: 'OK' });

        await expect(service.deleteRecipe(recipeId)).resolves.toBeUndefined();
    });

    it.each([
        [{ status: 'RECIPE_NOT_FOUND' }, 404, 'RECIPE_NOT_FOUND'],
        [{ status: 'RECIPE_READ_ONLY' }, 422, 'RECIPE_READ_ONLY'],
        [{ status: 'RECIPE_IN_USE', productCount: 2 }, 409, 'RECIPE_IN_USE'],
    ])('kết quả xóa %j', async (result, statusCode, code) => {
        repository.deleteRecipe.mockResolvedValue(result);

        const error = await rejection(service.deleteRecipe(recipeId));

        expect(error).toMatchObject({ statusCode, code });
    });

    it('xóa công thức đang dùng báo số sản phẩm', async () => {
        repository.deleteRecipe.mockResolvedValue({ status: 'RECIPE_IN_USE', productCount: 3 });

        const error = await rejection(service.deleteRecipe(recipeId));

        expect(error.details).toEqual({ productCount: 3 });
        expect(error.message).toContain('3 sản phẩm');
    });
});

describe('gán sản phẩm cho công thức', () => {
    beforeEach(() => {
        repository.findRecipeDetail.mockResolvedValue({
            recipe: recipeRow(),
            items: [itemRow()],
            products: [{ productId, sku: 'BH-001', name: 'Bó hồng pastel', status: 'ACTIVE', isDefault: true }],
        });
    });

    it('thành công trả công thức kèm sản phẩm', async () => {
        repository.setRecipeProducts.mockResolvedValue({ status: 'OK' });

        const view = await service.setRecipeProducts(recipeId, { products: [{ productId, isDefault: true }] });

        expect(repository.setRecipeProducts).toHaveBeenCalledWith(recipeId, {
            products: [{ productId, isDefault: true }],
        });
        expect(view.products).toHaveLength(1);
    });

    it('sản phẩm không tồn tại trả 422 kèm danh sách', async () => {
        repository.setRecipeProducts.mockResolvedValue({ status: 'PRODUCT_NOT_FOUND', productIds: [productId] });

        const error = await rejection(service.setRecipeProducts(recipeId, { products: [{ productId, isDefault: false }] }));

        expect(error).toMatchObject({ statusCode: 422, code: 'PRODUCT_NOT_FOUND' });
        expect(error.details).toEqual({ productIds: [productId] });
    });

    it('công thức không tồn tại trả 404', async () => {
        repository.setRecipeProducts.mockResolvedValue({ status: 'RECIPE_NOT_FOUND' });

        const error = await rejection(service.setRecipeProducts(recipeId, { products: [] }));

        expect(error.statusCode).toBe(404);
    });
});

describe('route công thức yêu cầu role ADMIN', () => {
    const base = '/api/v1/admin/recipes';
    const routes = [
        ['get', base],
        ['post', base],
        ['get', `${base}/${recipeId}`],
        ['patch', `${base}/${recipeId}`],
        ['delete', `${base}/${recipeId}`],
        ['put', `${base}/${recipeId}/products`],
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

    it('ADMIN tạo công thức thiếu nguyên liệu bị từ chối 422 trước khi chạm DB', async () => {
        const token = signAccessToken({ sub: adminId, roles: ['ADMIN'] });
        const response = await request(app)
            .post(base)
            .set('Authorization', `Bearer ${token}`)
            .send({ ...validCreate, items: [] });

        expect(response.status).toBe(422);
        expect(repository.createRecipe).not.toHaveBeenCalled();
    });

    it('ADMIN gửi recipeId không phải UUID bị từ chối 422', async () => {
        const token = signAccessToken({ sub: adminId, roles: ['ADMIN'] });
        const response = await request(app).get(`${base}/khong-phai-uuid`).set('Authorization', `Bearer ${token}`);

        expect(response.status).toBe(422);
    });
});
