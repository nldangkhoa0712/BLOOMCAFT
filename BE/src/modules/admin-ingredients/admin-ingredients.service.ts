import { ApiError } from '../../utils/api-error';
import type { PaginationMeta } from '../../utils/api-response';
import { isUniqueViolation } from '../../utils/db-error';
import * as repository from './admin-ingredients.repository';
import type { IngredientLedgerRow, IngredientRow } from './admin-ingredients.repository';
import { availableQuantity, normalizeQuantity } from './admin-ingredients.rules';
import type {
    AdjustIngredientInput,
    CreateIngredientInput,
    IngredientLedgerQuery,
    IngredientListQuery,
    ReceiveIngredientInput,
    UpdateIngredientInput,
} from './admin-ingredients.schema';

export interface IngredientView {
    id: string;
    code: string;
    name: string;
    ingredientType: string;
    color: string | null;
    unit: string;
    unitCost: string;
    isActive: boolean;
    onHandQty: string;
    reservedQty: string;
    availableQty: string;
    createdAt: string;
    updatedAt: string;
}

export interface IngredientLedgerEntryView {
    id: string;
    transactionType: string;
    quantityDelta: string;
    unitCostSnapshot: string | null;
    note: string | null;
    createdAt: string;
    createdByName: string | null;
}

export function buildIngredientView(row: IngredientRow): IngredientView {
    return {
        ...row,
        onHandQty: normalizeQuantity(row.onHandQty),
        reservedQty: normalizeQuantity(row.reservedQty),
        availableQty: availableQuantity(row.onHandQty, row.reservedQty),
    };
}

export function buildLedgerEntry(row: IngredientLedgerRow): IngredientLedgerEntryView {
    return { ...row, quantityDelta: normalizeQuantity(row.quantityDelta) };
}

function paginate(total: number, page: number, limit: number): PaginationMeta {
    const totalPages = total === 0 ? 0 : Math.ceil(total / limit);
    return {
        page,
        limit,
        totalItems: total,
        totalPages,
        hasNextPage: page < totalPages,
        hasPreviousPage: page > 1 && totalPages > 0,
    };
}

const ingredientNotFound = (): ApiError => new ApiError(404, 'INGREDIENT_NOT_FOUND', 'Không tìm thấy nguyên liệu');

export async function listIngredients(
    query: IngredientListQuery,
): Promise<{ items: IngredientView[]; meta: PaginationMeta }> {
    const { rows, total } = await repository.findIngredientPage(query);
    return { items: rows.map(buildIngredientView), meta: paginate(total, query.page, query.limit) };
}

export async function getIngredient(ingredientId: string): Promise<IngredientView> {
    const row = await repository.findIngredientById(ingredientId);
    if (!row) throw ingredientNotFound();
    return buildIngredientView(row);
}

export async function createIngredient(input: CreateIngredientInput): Promise<IngredientView> {
    try {
        return await getIngredient(await repository.insertIngredient(input));
    } catch (error) {
        if (isUniqueViolation(error, 'ingredients_code_key')) {
            throw new ApiError(409, 'INGREDIENT_CODE_EXISTS', 'Mã nguyên liệu đã tồn tại');
        }
        throw error;
    }
}

export async function updateIngredient(ingredientId: string, input: UpdateIngredientInput): Promise<IngredientView> {
    if (!(await repository.updateIngredient(ingredientId, input))) throw ingredientNotFound();
    return getIngredient(ingredientId);
}

export async function listLedger(
    ingredientId: string,
    query: IngredientLedgerQuery,
): Promise<{ entries: IngredientLedgerEntryView[]; meta: PaginationMeta }> {
    // Phân biệt "nguyên liệu không tồn tại" với "chưa có giao dịch nào".
    await getIngredient(ingredientId);
    const { rows, total } = await repository.findIngredientLedger(ingredientId, query);
    return { entries: rows.map(buildLedgerEntry), meta: paginate(total, query.page, query.limit) };
}

export async function receiveIngredient(
    adminId: string,
    ingredientId: string,
    input: ReceiveIngredientInput,
): Promise<IngredientView> {
    const result = await repository.receiveIngredient(adminId, ingredientId, input.quantity, input.note ?? null);
    if (result.status === 'INGREDIENT_NOT_FOUND') throw ingredientNotFound();
    return getIngredient(ingredientId);
}

export async function adjustIngredient(
    adminId: string,
    ingredientId: string,
    input: AdjustIngredientInput,
): Promise<IngredientView> {
    const result = await repository.adjustIngredient(adminId, ingredientId, input.newOnHandQty, input.note);

    switch (result.status) {
        case 'OK':
            return getIngredient(ingredientId);
        case 'INGREDIENT_NOT_FOUND':
            throw ingredientNotFound();
        case 'NO_CHANGE':
            throw new ApiError(422, 'STOCK_NOT_CHANGED', 'Số lượng mới bằng tồn hiện tại nên không có gì để điều chỉnh');
        case 'BELOW_RESERVED':
            throw new ApiError(
                422,
                'STOCK_BELOW_RESERVED',
                `Tồn thực tế không được thấp hơn ${result.reservedQty} đang được giữ chỗ`,
                { reservedQty: result.reservedQty },
            );
    }
}
