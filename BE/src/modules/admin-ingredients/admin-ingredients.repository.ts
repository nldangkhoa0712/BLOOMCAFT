import { and, asc, count, desc, eq, ilike, or, sql, type SQL } from 'drizzle-orm';
import { db } from '../../configs/db';
import {
    ingredientsInInventory as ingredients,
    inventoryBalancesInInventory as balances,
    inventoryTransactionsInInventory as transactions,
    usersInIdentity,
} from '../../db/drizzle/schema';
import { containsPattern } from '../../utils/sql-like';
import type { Tx } from '../addresses/addresses.repository';
import {
    adjustmentDelta,
    canSetOnHandTo,
    fromThousandths,
    toThousandths,
} from './admin-ingredients.rules';
import type {
    CreateIngredientInput,
    IngredientLedgerQuery,
    IngredientListQuery,
    UpdateIngredientInput,
} from './admin-ingredients.schema';

const now = (): string => new Date().toISOString();

export interface IngredientRow {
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
    createdAt: string;
    updatedAt: string;
}

export interface IngredientLedgerRow {
    id: string;
    transactionType: string;
    quantityDelta: string;
    unitCostSnapshot: string | null;
    note: string | null;
    createdAt: string;
    createdByName: string | null;
}

const onHandExpr = sql<string>`coalesce(${balances.onHandQty}, 0)::text`;
const reservedExpr = sql<string>`coalesce(${balances.reservedQty}, 0)::text`;

const ingredientColumns = {
    id: ingredients.id,
    code: ingredients.code,
    name: ingredients.name,
    ingredientType: ingredients.ingredientType,
    color: ingredients.color,
    unit: ingredients.unit,
    unitCost: ingredients.unitCost,
    isActive: ingredients.isActive,
    onHandQty: onHandExpr,
    reservedQty: reservedExpr,
    createdAt: ingredients.createdAt,
    updatedAt: ingredients.updatedAt,
};

function ingredientQuery() {
    return db.select(ingredientColumns).from(ingredients).leftJoin(balances, eq(balances.ingredientId, ingredients.id));
}

function buildConditions(query: IngredientListQuery): SQL | undefined {
    const conditions: SQL[] = [];

    if (query.type) conditions.push(eq(ingredients.ingredientType, query.type));
    if (query.search) {
        const pattern = containsPattern(query.search);
        const searchCondition = or(ilike(ingredients.name, pattern), ilike(ingredients.code, pattern));
        if (searchCondition) conditions.push(searchCondition);
    }

    return conditions.length > 0 ? and(...conditions) : undefined;
}

export async function findIngredientPage(
    query: IngredientListQuery,
): Promise<{ rows: IngredientRow[]; total: number }> {
    const where = buildConditions(query);

    const [totalRow] = await db.select({ total: count() }).from(ingredients).where(where);

    const rows = await ingredientQuery()
        .where(where)
        .orderBy(asc(ingredients.name), asc(ingredients.id))
        .limit(query.limit)
        .offset((query.page - 1) * query.limit);

    return { rows, total: totalRow?.total ?? 0 };
}

export async function findIngredientById(id: string): Promise<IngredientRow | null> {
    const [row] = await ingredientQuery().where(eq(ingredients.id, id)).limit(1);
    return row ?? null;
}

/** Tạo nguyên liệu kèm dòng tồn 0 trong cùng transaction. Vi phạm unique (trùng mã) được ném ra cho service. */
export async function insertIngredient(input: CreateIngredientInput): Promise<string> {
    return db.transaction(async (tx) => {
        const [created] = await tx
            .insert(ingredients)
            .values({
                code: input.code,
                name: input.name,
                ingredientType: input.ingredientType,
                color: input.color ?? null,
                unit: input.unit,
                unitCost: input.unitCost.toFixed(2),
                isActive: input.isActive,
            })
            .returning({ id: ingredients.id });

        await tx.insert(balances).values({ ingredientId: created!.id });
        return created!.id;
    });
}

export async function updateIngredient(id: string, input: UpdateIngredientInput): Promise<boolean> {
    const updated = await db
        .update(ingredients)
        .set({
            ...(input.name !== undefined ? { name: input.name } : {}),
            ...(input.ingredientType !== undefined ? { ingredientType: input.ingredientType } : {}),
            ...(input.color !== undefined ? { color: input.color } : {}),
            ...(input.unit !== undefined ? { unit: input.unit } : {}),
            ...(input.unitCost !== undefined ? { unitCost: input.unitCost.toFixed(2) } : {}),
            ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
            updatedAt: now(),
        })
        .where(eq(ingredients.id, id))
        .returning({ id: ingredients.id });

    return updated.length > 0;
}

export async function findIngredientLedger(
    ingredientId: string,
    query: IngredientLedgerQuery,
): Promise<{ rows: IngredientLedgerRow[]; total: number }> {
    const where = eq(transactions.ingredientId, ingredientId);

    const [totalRow] = await db.select({ total: count() }).from(transactions).where(where);

    const rows = await db
        .select({
            id: transactions.id,
            transactionType: transactions.transactionType,
            quantityDelta: transactions.quantityDelta,
            unitCostSnapshot: transactions.unitCostSnapshot,
            note: transactions.note,
            createdAt: transactions.createdAt,
            createdByName: usersInIdentity.fullName,
        })
        .from(transactions)
        .leftJoin(usersInIdentity, eq(usersInIdentity.id, transactions.createdBy))
        .where(where)
        .orderBy(desc(transactions.createdAt), asc(transactions.id))
        .limit(query.limit)
        .offset((query.page - 1) * query.limit);

    return { rows, total: totalRow?.total ?? 0 };
}

/** Khóa dòng tồn của nguyên liệu; tạo dòng mới (tồn 0) nếu nguyên liệu cũ chưa có. */
async function lockBalance(tx: Tx, ingredientId: string): Promise<{ onHandQty: string; reservedQty: string }> {
    await tx.insert(balances).values({ ingredientId }).onConflictDoNothing({ target: balances.ingredientId });

    const [row] = await tx
        .select({ onHandQty: balances.onHandQty, reservedQty: balances.reservedQty })
        .from(balances)
        .where(eq(balances.ingredientId, ingredientId))
        .for('update')
        .limit(1);

    return row!;
}

async function findUnitCost(tx: Tx, ingredientId: string): Promise<string | null> {
    const [row] = await tx
        .select({ unitCost: ingredients.unitCost })
        .from(ingredients)
        .where(eq(ingredients.id, ingredientId))
        .limit(1);
    return row?.unitCost ?? null;
}

export type ReceiveResult = { status: 'OK' } | { status: 'INGREDIENT_NOT_FOUND' };

/** Nhập kho nguyên liệu: cộng `on_hand_qty`, ghi sổ loại `IN` kèm đơn giá tại thời điểm nhập. */
export async function receiveIngredient(
    adminId: string,
    ingredientId: string,
    quantity: number,
    note: string | null,
): Promise<ReceiveResult> {
    return db.transaction(async (tx): Promise<ReceiveResult> => {
        const unitCost = await findUnitCost(tx, ingredientId);
        if (unitCost === null) return { status: 'INGREDIENT_NOT_FOUND' };

        const current = await lockBalance(tx, ingredientId);
        const newOnHand = fromThousandths(toThousandths(current.onHandQty) + toThousandths(quantity));

        await tx
            .update(balances)
            .set({ onHandQty: newOnHand, updatedAt: now() })
            .where(eq(balances.ingredientId, ingredientId));

        await tx.insert(transactions).values({
            ingredientId,
            transactionType: 'IN',
            quantityDelta: fromThousandths(toThousandths(quantity)),
            unitCostSnapshot: unitCost,
            note,
            createdBy: adminId,
        });

        return { status: 'OK' };
    });
}

export type AdjustResult =
    | { status: 'OK' }
    | { status: 'INGREDIENT_NOT_FOUND' }
    | { status: 'NO_CHANGE' }
    | { status: 'BELOW_RESERVED'; reservedQty: string };

/** Kiểm kê nguyên liệu: đặt lại `on_hand_qty`, ghi sổ loại `ADJUSTMENT` với phần chênh lệch. */
export async function adjustIngredient(
    adminId: string,
    ingredientId: string,
    targetOnHand: number,
    note: string,
): Promise<AdjustResult> {
    return db.transaction(async (tx): Promise<AdjustResult> => {
        const unitCost = await findUnitCost(tx, ingredientId);
        if (unitCost === null) return { status: 'INGREDIENT_NOT_FOUND' };

        const current = await lockBalance(tx, ingredientId);

        if (!canSetOnHandTo(current.reservedQty, targetOnHand)) {
            return { status: 'BELOW_RESERVED', reservedQty: fromThousandths(toThousandths(current.reservedQty)) };
        }

        const delta = adjustmentDelta(current.onHandQty, targetOnHand);
        if (toThousandths(delta) === 0) return { status: 'NO_CHANGE' };

        await tx
            .update(balances)
            .set({ onHandQty: fromThousandths(toThousandths(targetOnHand)), updatedAt: now() })
            .where(eq(balances.ingredientId, ingredientId));

        await tx.insert(transactions).values({
            ingredientId,
            transactionType: 'ADJUSTMENT',
            quantityDelta: delta,
            unitCostSnapshot: unitCost,
            note,
            createdBy: adminId,
        });

        return { status: 'OK' };
    });
}
