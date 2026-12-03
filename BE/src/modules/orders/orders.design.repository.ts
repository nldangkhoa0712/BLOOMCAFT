import { and, asc, eq, inArray, ne, sql } from 'drizzle-orm';
import { db } from '../../configs/db';
import {
    bouquetDesignVersionsInAiDesigner as versions,
    bouquetDesignsInAiDesigner as designs,
    bouquetRecipeItemsInInventory as recipeItems,
    bouquetRecipesInInventory as recipes,
    ingredientsInInventory as ingredients,
    inventoryBalancesInInventory as balances,
    inventoryReservationsInInventory as reservations,
    orderItemsInCommerce,
    orderStatusHistoriesInCommerce,
    ordersInCommerce,
} from '../../db/drizzle/schema';
import { insertAddress, type Tx } from '../addresses/addresses.repository';
import { normalizeQuantity } from '../admin-ingredients/admin-ingredients.rules';
import {
    buildRecipeSnapshot,
    findIngredientIssues,
    isOrderableSelection,
    type DesignOrderLine,
    type IngredientIssue,
} from './orders.design.rules';
import {
    insertOrderRow,
    resolveShippingSnapshot,
    type AddressSource,
    type PaymentMethod,
} from './orders.repository';
import { computeTotals, toMinor } from './orders.rules';

const now = (): string => new Date().toISOString();

export interface DesignOrderData {
    designId: string;
    versionId: string;
    designStatus: string;
    versionStatus: string;
    recipeId: string;
    recipeCode: string;
    recipeName: string | null;
    materialCost: string | null;
    laborCost: string | null;
    /** Giá khách đã thấy khi chọn phương án; đơn dùng đúng giá này, không tính lại theo giá nguyên liệu hiện tại. */
    price: string;
    explanation: string | null;
    lines: DesignOrderLine[];
    existingOrder: { id: string; orderNumber: string } | null;
}

/**
 * Đọc dữ liệu cần để đặt mua một phiên bản thiết kế. `lock = true` (khi đặt hàng) khóa dòng thiết kế và các dòng tồn
 * nguyên liệu theo thứ tự id để hai đơn đồng thời không giữ cùng một lượng tồn. Trả `null` nếu không thấy thiết kế
 * của người này hoặc phiên bản.
 */
async function loadDesignOrderData(
    tx: Tx,
    userId: string,
    designId: string,
    versionId: string,
    lock: boolean,
): Promise<{ status: 'DESIGN_NOT_FOUND' | 'VERSION_NOT_FOUND' } | { status: 'OK'; data: DesignOrderData }> {
    const designQuery = tx
        .select({ id: designs.id, status: designs.status })
        .from(designs)
        .where(and(eq(designs.id, designId), eq(designs.userId, userId)));
    const [design] = lock ? await designQuery.for('update').limit(1) : await designQuery.limit(1);
    if (!design) return { status: 'DESIGN_NOT_FOUND' };

    const [version] = await tx
        .select({
            id: versions.id,
            status: versions.status,
            estimatedPrice: versions.estimatedPrice,
            explanation: versions.explanation,
            recipeId: recipes.id,
            recipeCode: recipes.recipeCode,
            recipeName: recipes.name,
            materialCost: recipes.materialCost,
            laborCost: recipes.laborCost,
        })
        .from(versions)
        .innerJoin(recipes, eq(recipes.id, versions.recipeId))
        .where(and(eq(versions.id, versionId), eq(versions.designId, designId)))
        .limit(1);
    if (!version) return { status: 'VERSION_NOT_FOUND' };

    const itemRows = await tx
        .select({
            ingredientId: ingredients.id,
            code: ingredients.code,
            name: ingredients.name,
            unit: ingredients.unit,
            active: ingredients.isActive,
            quantity: recipeItems.quantity,
            unitCostSnapshot: recipeItems.unitCostSnapshot,
        })
        .from(recipeItems)
        .innerJoin(ingredients, eq(ingredients.id, recipeItems.ingredientId))
        .where(eq(recipeItems.recipeId, version.recipeId))
        .orderBy(asc(ingredients.id));

    const ingredientIds = itemRows.map((row) => row.ingredientId);
    const balanceQuery = tx
        .select({
            ingredientId: balances.ingredientId,
            onHandQty: balances.onHandQty,
            reservedQty: balances.reservedQty,
        })
        .from(balances)
        .where(inArray(balances.ingredientId, ingredientIds.length > 0 ? ingredientIds : ['00000000-0000-0000-0000-000000000000']))
        .orderBy(asc(balances.ingredientId));
    const balanceRows = lock ? await balanceQuery.for('update') : await balanceQuery;
    const balanceById = new Map(balanceRows.map((row) => [row.ingredientId, row]));

    const [existing] = await tx
        .select({ id: ordersInCommerce.id, orderNumber: ordersInCommerce.orderNumber })
        .from(orderItemsInCommerce)
        .innerJoin(ordersInCommerce, eq(ordersInCommerce.id, orderItemsInCommerce.orderId))
        .where(and(eq(orderItemsInCommerce.bouquetDesignVersionId, versionId), ne(ordersInCommerce.status, 'CANCELLED')))
        .limit(1);

    return {
        status: 'OK',
        data: {
            designId,
            versionId,
            designStatus: design.status,
            versionStatus: version.status,
            recipeId: version.recipeId,
            recipeCode: version.recipeCode,
            recipeName: version.recipeName,
            materialCost: version.materialCost,
            laborCost: version.laborCost,
            price: version.estimatedPrice,
            explanation: version.explanation,
            lines: itemRows.map((row) => {
                const balance = balanceById.get(row.ingredientId);
                return {
                    ...row,
                    quantity: normalizeQuantity(row.quantity),
                    onHandQty: balance?.onHandQty ?? '0',
                    reservedQty: balance?.reservedQty ?? '0',
                };
            }),
            existingOrder: existing ?? null,
        },
    };
}

export type DesignQuoteResult =
    | { status: 'DESIGN_NOT_FOUND' | 'VERSION_NOT_FOUND' | 'NOT_SELECTED' }
    | { status: 'OK'; data: DesignOrderData; issues: IngredientIssue[] };

/** Báo giá đặt mua cho checkout: không khóa gì, chỉ cho khách thấy giá, nguyên liệu và cảnh báo thiếu tồn. */
export async function findDesignQuote(userId: string, designId: string, versionId: string): Promise<DesignQuoteResult> {
    return db.transaction(async (tx): Promise<DesignQuoteResult> => {
        const loaded = await loadDesignOrderData(tx, userId, designId, versionId, false);
        if (loaded.status !== 'OK') return loaded;
        if (!isOrderableSelection(loaded.data.designStatus, loaded.data.versionStatus)) return { status: 'NOT_SELECTED' };
        return { status: 'OK', data: loaded.data, issues: findIngredientIssues(loaded.data.lines) };
    });
}

export interface CreateDesignOrderParams {
    userId: string;
    designId: string;
    versionId: string;
    address: AddressSource;
    deliveryDate: string;
    deliveryNote: string | null;
    paymentMethod: PaymentMethod;
    now: Date;
}

export type CreateDesignOrderResult =
    | { status: 'OK'; orderId: string }
    | { status: 'DESIGN_NOT_FOUND' | 'VERSION_NOT_FOUND' | 'NOT_SELECTED' | 'ADDRESS_NOT_FOUND' | 'ORDER_NUMBER_EXHAUSTED' }
    | { status: 'ALREADY_ORDERED'; orderId: string; orderNumber: string }
    | { status: 'INGREDIENT_ISSUES'; issues: IngredientIssue[] };

/**
 * Đặt mua bó hoa thiết kế bằng AI (1 bó): trong một transaction kiểm tra lại tồn nguyên liệu, ghi đơn và dòng đơn
 * `CUSTOM` kèm bản chụp công thức, giữ chỗ từng nguyên liệu (`reserved_qty`), ghi lịch sử. Giỏ hàng không bị đụng tới.
 */
export async function createDesignOrder(params: CreateDesignOrderParams): Promise<CreateDesignOrderResult> {
    return db.transaction(async (tx): Promise<CreateDesignOrderResult> => {
        const loaded = await loadDesignOrderData(tx, params.userId, params.designId, params.versionId, true);
        if (loaded.status !== 'OK') return loaded;
        const { data } = loaded;

        if (!isOrderableSelection(data.designStatus, data.versionStatus)) return { status: 'NOT_SELECTED' };
        if (data.existingOrder) {
            return { status: 'ALREADY_ORDERED', orderId: data.existingOrder.id, orderNumber: data.existingOrder.orderNumber };
        }
        if (data.lines.length === 0) return { status: 'INGREDIENT_ISSUES', issues: [] };

        const issues = findIngredientIssues(data.lines);
        if (issues.length > 0) return { status: 'INGREDIENT_ISSUES', issues };

        const snapshot = await resolveShippingSnapshot(tx, params.userId, params.address);
        if (!snapshot) return { status: 'ADDRESS_NOT_FOUND' };

        const order = await insertOrderRow(tx, {
            userId: params.userId,
            snapshot,
            deliveryDate: params.deliveryDate,
            deliveryNote: params.deliveryNote,
            totals: computeTotals(toMinor(data.price)),
            paymentMethod: params.paymentMethod,
            now: params.now,
        });
        if (!order) return { status: 'ORDER_NUMBER_EXHAUSTED' };

        const [item] = await tx
            .insert(orderItemsInCommerce)
            .values({
                orderId: order.id,
                itemType: 'CUSTOM',
                productId: null,
                bouquetDesignVersionId: data.versionId,
                productNameSnapshot: data.recipeName ?? 'Bó hoa thiết kế bằng AI',
                recipeSnapshot: buildRecipeSnapshot({ ...data, sellingPrice: data.price }),
                quantity: 1,
                unitPrice: data.price,
                lineTotal: data.price,
            })
            .returning({ id: orderItemsInCommerce.id });

        // `data.lines` đã sắp theo id nguyên liệu, khớp thứ tự khóa ở trên.
        for (const line of data.lines) {
            await tx
                .update(balances)
                .set({ reservedQty: sql`${balances.reservedQty} + ${line.quantity}::numeric`, updatedAt: now() })
                .where(eq(balances.ingredientId, line.ingredientId));
        }

        await tx.insert(reservations).values(
            data.lines.map((line) => ({
                orderId: order.id,
                orderItemId: item!.id,
                ingredientId: line.ingredientId,
                quantity: line.quantity,
                status: 'ACTIVE',
            })),
        );

        await tx.insert(orderStatusHistoriesInCommerce).values({
            orderId: order.id,
            fromStatus: null,
            toStatus: 'PENDING',
            changedBy: params.userId,
            reason: 'Khách đặt mua bó hoa thiết kế bằng AI',
        });

        if (params.address.kind === 'new' && params.address.save) {
            await insertAddress(tx, params.userId, params.address.value);
        }

        return { status: 'OK', orderId: order.id };
    });
}
