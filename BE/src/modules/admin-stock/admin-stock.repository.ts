import { and, asc, count, desc, eq, ilike, isNull, or, sql, type SQL } from 'drizzle-orm';
import { db } from '../../configs/db';
import {
    finishedGoodsInventoryInInventory as stock,
    inventoryTransactionsInInventory as transactions,
    ordersInCommerce,
    productImagesInCatalog,
    productsInCatalog as products,
    usersInIdentity,
} from '../../db/drizzle/schema';
import { containsPattern } from '../../utils/sql-like';
import type { Tx } from '../addresses/addresses.repository';
import { adjustmentDelta, canSetOnHandTo } from './admin-stock.rules';
import type { StockLedgerQuery, StockListQuery } from './admin-stock.schema';

const now = (): string => new Date().toISOString();

export interface StockRow {
    productId: string;
    sku: string;
    name: string;
    slug: string;
    status: string;
    onHandQty: number;
    reservedQty: number;
    imageUrl: string | null;
    imageAlt: string | null;
}

export interface LedgerRow {
    id: string;
    transactionType: string;
    quantityDelta: string;
    note: string | null;
    referenceType: string | null;
    orderNumber: string | null;
    createdAt: string;
    createdByName: string | null;
}

const onHandExpr = sql<number>`coalesce(${stock.onHandQty}, 0)`;
const reservedExpr = sql<number>`coalesce(${stock.reservedQty}, 0)`;

const stockColumns = {
    productId: products.id,
    sku: products.sku,
    name: products.name,
    slug: products.slug,
    status: products.status,
    onHandQty: onHandExpr,
    reservedQty: reservedExpr,
    imageUrl: productImagesInCatalog.secureUrl,
    imageAlt: productImagesInCatalog.altText,
};

function stockQuery() {
    return db
        .select(stockColumns)
        .from(products)
        .leftJoin(stock, eq(stock.productId, products.id))
        .leftJoin(
            productImagesInCatalog,
            and(eq(productImagesInCatalog.productId, products.id), eq(productImagesInCatalog.isPrimary, true)),
        );
}

function buildConditions(query: StockListQuery): SQL | undefined {
    const conditions: SQL[] = [isNull(products.deletedAt)];

    if (query.search) {
        const pattern = containsPattern(query.search);
        const searchCondition = or(ilike(products.name, pattern), ilike(products.sku, pattern));
        if (searchCondition) conditions.push(searchCondition);
    }
    if (query.stock === 'IN') conditions.push(sql`${onHandExpr} - ${reservedExpr} > 0`);
    if (query.stock === 'OUT') conditions.push(sql`${onHandExpr} - ${reservedExpr} <= 0`);

    return and(...conditions);
}

export async function findStockPage(query: StockListQuery): Promise<{ rows: StockRow[]; total: number }> {
    const where = buildConditions(query);

    const [totalRow] = await db
        .select({ total: count() })
        .from(products)
        .leftJoin(stock, eq(stock.productId, products.id))
        .where(where);

    const rows = await stockQuery()
        .where(where)
        .orderBy(asc(products.name), asc(products.id))
        .limit(query.limit)
        .offset((query.page - 1) * query.limit);

    return { rows, total: totalRow?.total ?? 0 };
}

export async function findStockOfProduct(productId: string): Promise<StockRow | null> {
    const [row] = await stockQuery()
        .where(and(eq(products.id, productId), isNull(products.deletedAt)))
        .limit(1);
    return row ?? null;
}

export async function findLedger(
    productId: string,
    query: StockLedgerQuery,
): Promise<{ rows: LedgerRow[]; total: number }> {
    const where = eq(transactions.productId, productId);

    const [totalRow] = await db.select({ total: count() }).from(transactions).where(where);

    const rows = await db
        .select({
            id: transactions.id,
            transactionType: transactions.transactionType,
            quantityDelta: transactions.quantityDelta,
            note: transactions.note,
            referenceType: transactions.referenceType,
            orderNumber: ordersInCommerce.orderNumber,
            createdAt: transactions.createdAt,
            createdByName: usersInIdentity.fullName,
        })
        .from(transactions)
        .leftJoin(
            ordersInCommerce,
            and(eq(transactions.referenceType, 'ORDER'), eq(ordersInCommerce.id, transactions.referenceId)),
        )
        .leftJoin(usersInIdentity, eq(usersInIdentity.id, transactions.createdBy))
        .where(where)
        .orderBy(desc(transactions.createdAt), asc(transactions.id))
        .limit(query.limit)
        .offset((query.page - 1) * query.limit);

    return { rows, total: totalRow?.total ?? 0 };
}

/** Khóa dòng tồn của sản phẩm; tạo dòng mới (tồn 0) nếu đây là lần nhập kho đầu tiên. */
async function lockStockRow(tx: Tx, productId: string): Promise<{ onHandQty: number; reservedQty: number }> {
    await tx.insert(stock).values({ productId, onHandQty: 0, reservedQty: 0 }).onConflictDoNothing({
        target: stock.productId,
    });

    const [row] = await tx
        .select({ onHandQty: stock.onHandQty, reservedQty: stock.reservedQty })
        .from(stock)
        .where(eq(stock.productId, productId))
        .for('update')
        .limit(1);

    return row!;
}

async function productExists(tx: Tx, productId: string): Promise<boolean> {
    const [row] = await tx
        .select({ id: products.id })
        .from(products)
        .where(and(eq(products.id, productId), isNull(products.deletedAt)))
        .limit(1);
    return row !== undefined;
}

export type ReceiveResult = { status: 'OK' } | { status: 'PRODUCT_NOT_FOUND' };

/** Nhập kho: cộng `on_hand_qty` và ghi sổ loại `IN`. */
export async function receiveStock(
    adminId: string,
    productId: string,
    quantity: number,
    note: string | null,
): Promise<ReceiveResult> {
    return db.transaction(async (tx): Promise<ReceiveResult> => {
        if (!(await productExists(tx, productId))) return { status: 'PRODUCT_NOT_FOUND' };

        await lockStockRow(tx, productId);

        await tx
            .update(stock)
            .set({ onHandQty: sql`${stock.onHandQty} + ${quantity}`, updatedAt: now() })
            .where(eq(stock.productId, productId));

        await tx.insert(transactions).values({
            productId,
            transactionType: 'IN',
            quantityDelta: String(quantity),
            referenceType: 'MANUAL',
            note,
            createdBy: adminId,
        });

        return { status: 'OK' };
    });
}

export type AdjustResult =
    | { status: 'OK' }
    | { status: 'PRODUCT_NOT_FOUND' }
    | { status: 'NO_CHANGE' }
    | { status: 'BELOW_RESERVED'; reservedQty: number };

/** Kiểm kê: đặt lại `on_hand_qty`, ghi sổ loại `ADJUSTMENT` với phần chênh lệch. */
export async function adjustStock(
    adminId: string,
    productId: string,
    targetOnHand: number,
    note: string,
): Promise<AdjustResult> {
    return db.transaction(async (tx): Promise<AdjustResult> => {
        if (!(await productExists(tx, productId))) return { status: 'PRODUCT_NOT_FOUND' };

        const current = await lockStockRow(tx, productId);

        if (!canSetOnHandTo(current.reservedQty, targetOnHand)) {
            return { status: 'BELOW_RESERVED', reservedQty: current.reservedQty };
        }

        const delta = adjustmentDelta(current.onHandQty, targetOnHand);
        if (delta === 0) return { status: 'NO_CHANGE' };

        await tx.update(stock).set({ onHandQty: targetOnHand, updatedAt: now() }).where(eq(stock.productId, productId));

        await tx.insert(transactions).values({
            productId,
            transactionType: 'ADJUSTMENT',
            quantityDelta: String(delta),
            referenceType: 'MANUAL',
            note,
            createdBy: adminId,
        });

        return { status: 'OK' };
    });
}
