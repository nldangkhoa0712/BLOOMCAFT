import { ApiError } from '../../utils/api-error';
import type { PaginationMeta } from '../../utils/api-response';
import * as repository from './admin-stock.repository';
import type { LedgerRow, StockRow } from './admin-stock.repository';
import { availableQuantity } from './admin-stock.rules';
import type { AdjustStockInput, ReceiveStockInput, StockLedgerQuery, StockListQuery } from './admin-stock.schema';

export interface StockView {
    productId: string;
    sku: string;
    name: string;
    slug: string;
    status: string;
    onHandQty: number;
    reservedQty: number;
    availableQty: number;
    image: { secureUrl: string; altText: string | null } | null;
}

export interface LedgerEntryView {
    id: string;
    transactionType: string;
    quantityDelta: number;
    note: string | null;
    referenceType: string | null;
    orderNumber: string | null;
    createdAt: string;
    createdByName: string | null;
}

export function buildStockView(row: StockRow): StockView {
    return {
        productId: row.productId,
        sku: row.sku,
        name: row.name,
        slug: row.slug,
        status: row.status,
        onHandQty: row.onHandQty,
        reservedQty: row.reservedQty,
        availableQty: availableQuantity(row.onHandQty, row.reservedQty),
        image: row.imageUrl ? { secureUrl: row.imageUrl, altText: row.imageAlt } : null,
    };
}

export function buildLedgerEntry(row: LedgerRow): LedgerEntryView {
    return {
        id: row.id,
        transactionType: row.transactionType,
        // Thành phẩm luôn là số nguyên (ràng buộc DB), nhưng cột lưu `numeric(12,3)` nên trả về chuỗi "-2.000".
        quantityDelta: Math.trunc(Number(row.quantityDelta)),
        note: row.note,
        referenceType: row.referenceType,
        orderNumber: row.orderNumber,
        createdAt: row.createdAt,
        createdByName: row.createdByName,
    };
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

const productNotFound = (): ApiError => new ApiError(404, 'PRODUCT_NOT_FOUND', 'Không tìm thấy sản phẩm');

export async function listStock(query: StockListQuery): Promise<{ items: StockView[]; meta: PaginationMeta }> {
    const { rows, total } = await repository.findStockPage(query);
    return { items: rows.map(buildStockView), meta: paginate(total, query.page, query.limit) };
}

export async function getStock(productId: string): Promise<StockView> {
    const row = await repository.findStockOfProduct(productId);
    if (!row) throw productNotFound();
    return buildStockView(row);
}

export async function listLedger(
    productId: string,
    query: StockLedgerQuery,
): Promise<{ entries: LedgerEntryView[]; meta: PaginationMeta }> {
    // Phân biệt "sản phẩm không tồn tại" với "chưa có giao dịch nào".
    await getStock(productId);
    const { rows, total } = await repository.findLedger(productId, query);
    return { entries: rows.map(buildLedgerEntry), meta: paginate(total, query.page, query.limit) };
}

export async function receiveStock(
    adminId: string,
    productId: string,
    input: ReceiveStockInput,
): Promise<StockView> {
    const result = await repository.receiveStock(adminId, productId, input.quantity, input.note ?? null);
    if (result.status === 'PRODUCT_NOT_FOUND') throw productNotFound();
    return getStock(productId);
}

export async function adjustStock(adminId: string, productId: string, input: AdjustStockInput): Promise<StockView> {
    const result = await repository.adjustStock(adminId, productId, input.newOnHandQty, input.note);

    switch (result.status) {
        case 'OK':
            return getStock(productId);
        case 'PRODUCT_NOT_FOUND':
            throw productNotFound();
        case 'NO_CHANGE':
            throw new ApiError(422, 'STOCK_NOT_CHANGED', 'Số lượng mới bằng tồn hiện tại nên không có gì để điều chỉnh');
        case 'BELOW_RESERVED':
            throw new ApiError(
                422,
                'STOCK_BELOW_RESERVED',
                `Tồn thực tế không được thấp hơn ${result.reservedQty} sản phẩm đang được giữ chỗ cho các đơn hàng`,
                { reservedQty: result.reservedQty },
            );
    }
}
