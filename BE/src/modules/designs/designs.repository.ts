import { and, asc, count, desc, eq, gte, inArray, ne, or, sql } from 'drizzle-orm';
import { db } from '../../configs/db';
import {
    aiGenerationLogsInAiDesigner as logs,
    bouquetDesignVersionsInAiDesigner as versions,
    bouquetDesignsInAiDesigner as designs,
    bouquetRecipeItemsInInventory as recipeItems,
    bouquetRecipesInInventory as recipes,
    ingredientsInInventory as ingredients,
    inventoryBalancesInInventory as balances,
    orderItemsInCommerce,
    ordersInCommerce,
} from '../../db/drizzle/schema';
import { isUniqueViolation } from '../../utils/db-error';
import type { Tx } from '../addresses/addresses.repository';
import { availableQuantity, fromThousandths, normalizeQuantity, toThousandths } from '../admin-ingredients/admin-ingredients.rules';
import { fromMinor } from '../orders/orders.rules';
import type { ParsedRequirements } from './designs.ai';
import {
    CANDIDATE_LIMITS,
    RECIPE_CODE_MAX_ATTEMPTS,
    colorMatches,
    generateAiRecipeCode,
    type Candidate,
    type EvaluationResult,
} from './designs.rules';
import type { CreateDesignInput } from './designs.schema';

export interface DesignRow {
    id: string;
    userId: string;
    originalPrompt: string;
    occasion: string | null;
    recipientType: string | null;
    budget: string | null;
    preferredColors: unknown;
    style: string | null;
    parsedRequirements: unknown;
    status: string;
    createdAt: string;
    updatedAt: string;
}

const designColumns = {
    id: designs.id,
    userId: designs.userId,
    originalPrompt: designs.originalPrompt,
    occasion: designs.occasion,
    recipientType: designs.recipientType,
    budget: designs.budget,
    preferredColors: designs.preferredColors,
    style: designs.style,
    parsedRequirements: designs.parsedRequirements,
    status: designs.status,
    createdAt: designs.createdAt,
    updatedAt: designs.updatedAt,
};

export async function insertDesign(userId: string, input: CreateDesignInput): Promise<DesignRow> {
    const [row] = await db
        .insert(designs)
        .values({
            userId,
            originalPrompt: input.prompt,
            occasion: input.occasion ?? null,
            recipientType: input.recipientType ?? null,
            budget: input.budget !== undefined ? input.budget.toFixed(2) : null,
            preferredColors: input.colors,
            style: input.style ?? null,
        })
        .returning(designColumns);
    return row!;
}

/** Thiết kế của đúng chủ sở hữu; người khác hoặc id sai đều coi là không tìm thấy. */
export async function findOwnedDesign(userId: string, designId: string): Promise<DesignRow | null> {
    const [row] = await db
        .select(designColumns)
        .from(designs)
        .where(and(eq(designs.id, designId), eq(designs.userId, userId)))
        .limit(1);
    return row ?? null;
}

export async function saveParsedRequirements(designId: string, parsed: ParsedRequirements): Promise<void> {
    await db.update(designs).set({ parsedRequirements: parsed, updatedAt: sql`now()` }).where(eq(designs.id, designId));
}

/**
 * Số lượt tạo hoặc tạo lại trong khoảng thời gian: mỗi lượt kết thúc bằng đúng một dòng nhật ký
 * `OPTIMIZE`, hoặc `PARSE` thất bại (lượt dừng trước khi tới bước tối ưu).
 */
export async function countRecentAttempts(userId: string, since: Date): Promise<number> {
    const [row] = await db
        .select({ total: count() })
        .from(logs)
        .innerJoin(designs, eq(designs.id, logs.designId))
        .where(
            and(
                eq(designs.userId, userId),
                gte(logs.createdAt, since.toISOString()),
                or(eq(logs.operation, 'OPTIMIZE'), and(eq(logs.operation, 'PARSE'), eq(logs.status, 'FAILED'))),
            ),
        );
    return row?.total ?? 0;
}

export interface LogInput {
    designId: string;
    versionId?: string | null;
    operation: 'PARSE' | 'OPTIMIZE' | 'IMAGE';
    modelName: string | null;
    status: 'SUCCESS' | 'FAILED';
    durationMs: number;
    inputMetadata?: unknown;
    outputMetadata?: unknown;
    errorMessage?: string | null;
}

/** Nhật ký chỉ lưu số liệu kỹ thuật, không lưu nguyên văn prompt hay phản hồi của AI. */
export async function insertLog(input: LogInput): Promise<void> {
    await db.insert(logs).values({
        designId: input.designId,
        versionId: input.versionId ?? null,
        operation: input.operation,
        modelName: input.modelName,
        status: input.status,
        durationMs: Math.max(0, Math.round(input.durationMs)),
        inputMetadata: input.inputMetadata ?? null,
        outputMetadata: input.outputMetadata ?? null,
        errorMessage: input.errorMessage ?? null,
    });
}

/**
 * Nguyên liệu ứng viên cho AI: còn dùng và còn tồn khả dụng, mỗi loại tối đa N dòng,
 * ưu tiên màu khách chọn rồi theo tên cho ổn định.
 */
export async function findCandidates(preferredColors: readonly string[]): Promise<Candidate[]> {
    const rows = await db
        .select({
            id: ingredients.id,
            code: ingredients.code,
            name: ingredients.name,
            ingredientType: ingredients.ingredientType,
            color: ingredients.color,
            unit: ingredients.unit,
            unitCost: ingredients.unitCost,
            onHandQty: balances.onHandQty,
            reservedQty: balances.reservedQty,
        })
        .from(ingredients)
        .innerJoin(balances, eq(balances.ingredientId, ingredients.id))
        .where(and(eq(ingredients.isActive, true), sql`${balances.onHandQty} > ${balances.reservedQty}`))
        .orderBy(asc(ingredients.name), asc(ingredients.id));

    const all = rows.map(
        ({ onHandQty, reservedQty, ...row }): Candidate => ({
            ...row,
            ingredientType: row.ingredientType as Candidate['ingredientType'],
            availableQty: availableQuantity(onHandQty, reservedQty),
        }),
    );

    const result: Candidate[] = [];
    for (const type of ['FLOWER', 'WRAPPING', 'ACCESSORY'] as const) {
        const ofType = all.filter((item) => item.ingredientType === type);
        const matching = ofType.filter((item) => colorMatches(item.color, preferredColors));
        const others = ofType.filter((item) => !colorMatches(item.color, preferredColors));
        result.push(...[...matching, ...others].slice(0, CANDIDATE_LIMITS[type]));
    }
    return result;
}

export type SaveProposalsResult =
    | { status: 'OK'; versionIds: string[]; firstVersionNumber: number }
    | { status: 'DESIGN_NOT_FOUND' }
    | { status: 'DESIGN_CONFIRMED' };

type ValidEvaluation = Extract<EvaluationResult, { ok: true }>;

export interface ProposalToSave {
    title: string;
    explanation: string;
    evaluation: ValidEvaluation;
}

/**
 * Lưu các phương án hợp lệ trong một transaction: mỗi phiên bản có đúng một công thức `AI_CUSTOM` riêng
 * (ràng buộc `recipe_id` unique). Khoá dòng thiết kế để hai lượt tạo lại đồng thời không trùng số phiên bản.
 */
export async function saveProposals(
    userId: string,
    designId: string,
    proposals: ProposalToSave[],
    now: Date,
): Promise<SaveProposalsResult> {
    return db.transaction(async (tx): Promise<SaveProposalsResult> => {
        const [design] = await tx
            .select({ id: designs.id, status: designs.status })
            .from(designs)
            .where(and(eq(designs.id, designId), eq(designs.userId, userId)))
            .for('update')
            .limit(1);
        if (!design) return { status: 'DESIGN_NOT_FOUND' };
        if (design.status === 'CONFIRMED') return { status: 'DESIGN_CONFIRMED' };

        const [last] = await tx
            .select({ max: sql<number>`coalesce(max(${versions.versionNumber}), 0)::int` })
            .from(versions)
            .where(eq(versions.designId, designId));
        const firstVersionNumber = (last?.max ?? 0) + 1;

        const versionIds: string[] = [];
        for (const [index, proposal] of proposals.entries()) {
            const recipeId = await insertAiRecipe(tx, proposal, now);
            const [version] = await tx
                .insert(versions)
                .values({
                    designId,
                    versionNumber: firstVersionNumber + index,
                    recipeId,
                    estimatedPrice: fromMinor(proposal.evaluation.sellingMinor),
                    explanation: proposal.explanation,
                    status: 'PROPOSED',
                })
                .returning({ id: versions.id });
            versionIds.push(version!.id);
        }

        await tx.update(designs).set({ status: 'GENERATED', updatedAt: sql`now()` }).where(eq(designs.id, designId));
        return { status: 'OK', versionIds, firstVersionNumber };
    });
}

/** Tạo công thức AI; trùng mã thì thử mã khác trong savepoint để transaction ngoài không bị huỷ. */
async function insertAiRecipe(tx: Tx, proposal: ProposalToSave, now: Date): Promise<string> {
    const { evaluation } = proposal;

    for (let attempt = 1; ; attempt += 1) {
        try {
            return await tx.transaction(async (savepoint) => {
                const [recipe] = await savepoint
                    .insert(recipes)
                    .values({
                        recipeCode: generateAiRecipeCode(now),
                        name: proposal.title,
                        recipeSource: 'AI_CUSTOM',
                        materialCost: fromMinor(evaluation.materialMinor),
                        laborCost: fromMinor(evaluation.laborMinor),
                        sellingPrice: fromMinor(evaluation.sellingMinor),
                        isFeasible: true,
                    })
                    .returning({ id: recipes.id });

                await savepoint.insert(recipeItems).values(
                    evaluation.items.map((item) => ({
                        recipeId: recipe!.id,
                        ingredientId: item.ingredientId,
                        quantity: fromThousandths(toThousandths(item.quantity)),
                        unitCostSnapshot: item.unitCost,
                        isSubstitution: false,
                    })),
                );
                return recipe!.id;
            });
        } catch (error) {
            if (attempt < RECIPE_CODE_MAX_ATTEMPTS && isUniqueViolation(error, 'bouquet_recipes_recipe_code_key')) continue;
            throw error;
        }
    }
}

/** Các phương án đã có của thiết kế (id nguyên liệu + số lượng) để lần tạo lại đề xuất khác. */
export async function findPreviousProposals(
    designId: string,
): Promise<Array<Array<{ ingredientId: string; quantity: number }>>> {
    const rows = await db
        .select({ recipeId: recipeItems.recipeId, ingredientId: recipeItems.ingredientId, quantity: recipeItems.quantity })
        .from(versions)
        .innerJoin(recipeItems, eq(recipeItems.recipeId, versions.recipeId))
        .where(eq(versions.designId, designId))
        .orderBy(asc(versions.versionNumber));

    const byRecipe = new Map<string, Array<{ ingredientId: string; quantity: number }>>();
    for (const row of rows) {
        const list = byRecipe.get(row.recipeId) ?? [];
        list.push({ ingredientId: row.ingredientId, quantity: Number(row.quantity) });
        byRecipe.set(row.recipeId, list);
    }
    return [...byRecipe.values()];
}

export interface DesignListRow {
    id: string;
    originalPrompt: string;
    occasion: string | null;
    budget: string | null;
    status: string;
    createdAt: string;
    versionCount: number;
    selectedPrice: string | null;
}

export async function findDesignsPage(
    userId: string,
    page: number,
    limit: number,
): Promise<{ rows: DesignListRow[]; total: number }> {
    const where = eq(designs.userId, userId);
    const [totalRow] = await db.select({ total: count() }).from(designs).where(where);

    const rows = await db
        .select({
            id: designs.id,
            originalPrompt: designs.originalPrompt,
            occasion: designs.occasion,
            budget: designs.budget,
            status: designs.status,
            createdAt: designs.createdAt,
            versionCount: sql<number>`(select count(*)::int from ${versions} where ${versions.designId} = ${designs.id})`,
            selectedPrice: sql<string | null>`(select ${versions.estimatedPrice}::text from ${versions} where ${versions.designId} = ${designs.id} and ${versions.status} = 'SELECTED' limit 1)`,
        })
        .from(designs)
        .where(where)
        .orderBy(desc(designs.createdAt), asc(designs.id))
        .limit(limit)
        .offset((page - 1) * limit);

    return { rows, total: totalRow?.total ?? 0 };
}

export interface VersionItemRow {
    ingredientId: string;
    code: string;
    name: string;
    ingredientType: string;
    color: string | null;
    unit: string;
    active: boolean;
    quantity: string;
    unitCostSnapshot: string;
    availableQty: string;
}

export interface VersionRow {
    id: string;
    versionNumber: number;
    status: string;
    estimatedPrice: string;
    explanation: string | null;
    previewUrl: string | null;
    createdAt: string;
    recipeName: string | null;
    materialCost: string | null;
    laborCost: string | null;
    items: VersionItemRow[];
    /** Đơn hàng còn hiệu lực (chưa huỷ) đã đặt mua phiên bản này, nếu có. */
    order: { id: string; orderNumber: string } | null;
}

/** Thiết kế cùng mọi phiên bản, nguyên liệu và tồn khả dụng hiện tại (để cảnh báo thiếu tồn khi xem lại). */
export async function findDesignDetail(
    userId: string,
    designId: string,
): Promise<{ design: DesignRow; versions: VersionRow[] } | null> {
    const design = await findOwnedDesign(userId, designId);
    if (!design) return null;

    const versionRows = await db
        .select({
            id: versions.id,
            versionNumber: versions.versionNumber,
            status: versions.status,
            estimatedPrice: versions.estimatedPrice,
            explanation: versions.explanation,
            previewUrl: versions.previewUrl,
            createdAt: versions.createdAt,
            recipeId: versions.recipeId,
            recipeName: recipes.name,
            materialCost: recipes.materialCost,
            laborCost: recipes.laborCost,
        })
        .from(versions)
        .leftJoin(recipes, eq(recipes.id, versions.recipeId))
        .where(eq(versions.designId, designId))
        .orderBy(asc(versions.versionNumber));

    const recipeIds = versionRows.map((row) => row.recipeId).filter((id): id is string => id !== null);
    const itemRows =
        recipeIds.length === 0
            ? []
            : await db
                  .select({
                      recipeId: recipeItems.recipeId,
                      ingredientId: ingredients.id,
                      code: ingredients.code,
                      name: ingredients.name,
                      ingredientType: ingredients.ingredientType,
                      color: ingredients.color,
                      unit: ingredients.unit,
                      active: ingredients.isActive,
                      quantity: recipeItems.quantity,
                      unitCostSnapshot: recipeItems.unitCostSnapshot,
                      onHandQty: sql<string>`coalesce(${balances.onHandQty}, 0)::text`,
                      reservedQty: sql<string>`coalesce(${balances.reservedQty}, 0)::text`,
                  })
                  .from(recipeItems)
                  .innerJoin(ingredients, eq(ingredients.id, recipeItems.ingredientId))
                  .leftJoin(balances, eq(balances.ingredientId, ingredients.id))
                  .where(inArray(recipeItems.recipeId, recipeIds))
                  .orderBy(asc(ingredients.ingredientType), asc(ingredients.name));

    const itemsByRecipe = new Map<string, VersionItemRow[]>();
    for (const { recipeId, onHandQty, reservedQty, ...item } of itemRows) {
        const list = itemsByRecipe.get(recipeId) ?? [];
        list.push({
            ...item,
            quantity: normalizeQuantity(item.quantity),
            availableQty: availableQuantity(onHandQty, reservedQty),
        });
        itemsByRecipe.set(recipeId, list);
    }

    const orderRows =
        versionRows.length === 0
            ? []
            : await db
                  .select({
                      versionId: orderItemsInCommerce.bouquetDesignVersionId,
                      id: ordersInCommerce.id,
                      orderNumber: ordersInCommerce.orderNumber,
                  })
                  .from(orderItemsInCommerce)
                  .innerJoin(ordersInCommerce, eq(ordersInCommerce.id, orderItemsInCommerce.orderId))
                  .where(
                      and(
                          inArray(
                              orderItemsInCommerce.bouquetDesignVersionId,
                              versionRows.map((row) => row.id),
                          ),
                          ne(ordersInCommerce.status, 'CANCELLED'),
                      ),
                  );
    const orderByVersion = new Map(
        orderRows.flatMap((row) => (row.versionId ? [[row.versionId, { id: row.id, orderNumber: row.orderNumber }] as const] : [])),
    );

    return {
        design,
        versions: versionRows.map(({ recipeId, ...row }) => ({
            ...row,
            items: recipeId ? (itemsByRecipe.get(recipeId) ?? []) : [],
            order: orderByVersion.get(row.id) ?? null,
        })),
    };
}

export type SelectVersionResult =
    | { status: 'OK' }
    | { status: 'DESIGN_NOT_FOUND' }
    | { status: 'VERSION_NOT_FOUND' }
    | { status: 'DESIGN_CONFIRMED' }
    | { status: 'INSUFFICIENT_STOCK'; ingredientIds: string[] };

/**
 * Chọn một phiên bản: kiểm tra lại tồn khả dụng và nguyên liệu còn dùng, rồi đánh dấu phiên bản đó SELECTED,
 * các phiên bản khác REJECTED và thiết kế CONFIRMED. Chưa giữ chỗ tồn kho và chưa tạo đơn.
 */
export async function selectVersion(userId: string, designId: string, versionId: string): Promise<SelectVersionResult> {
    return db.transaction(async (tx): Promise<SelectVersionResult> => {
        const [design] = await tx
            .select({ id: designs.id, status: designs.status })
            .from(designs)
            .where(and(eq(designs.id, designId), eq(designs.userId, userId)))
            .for('update')
            .limit(1);
        if (!design) return { status: 'DESIGN_NOT_FOUND' };
        if (design.status === 'CONFIRMED') return { status: 'DESIGN_CONFIRMED' };

        const [version] = await tx
            .select({ id: versions.id, recipeId: versions.recipeId })
            .from(versions)
            .where(and(eq(versions.id, versionId), eq(versions.designId, designId)))
            .limit(1);
        if (!version || !version.recipeId) return { status: 'VERSION_NOT_FOUND' };

        const lines = await tx
            .select({
                ingredientId: recipeItems.ingredientId,
                quantity: recipeItems.quantity,
                active: ingredients.isActive,
                onHandQty: sql<string>`coalesce(${balances.onHandQty}, 0)::text`,
                reservedQty: sql<string>`coalesce(${balances.reservedQty}, 0)::text`,
            })
            .from(recipeItems)
            .innerJoin(ingredients, eq(ingredients.id, recipeItems.ingredientId))
            .leftJoin(balances, eq(balances.ingredientId, ingredients.id))
            .where(eq(recipeItems.recipeId, version.recipeId));

        const short = lines
            .filter(
                (line) =>
                    !line.active ||
                    toThousandths(availableQuantity(line.onHandQty, line.reservedQty)) < toThousandths(line.quantity),
            )
            .map((line) => line.ingredientId);
        if (short.length > 0) return { status: 'INSUFFICIENT_STOCK', ingredientIds: short };

        await tx
            .update(versions)
            .set({ status: 'REJECTED' })
            .where(and(eq(versions.designId, designId), sql`${versions.id} <> ${versionId}`));
        await tx.update(versions).set({ status: 'SELECTED' }).where(eq(versions.id, versionId));
        await tx.update(designs).set({ status: 'CONFIRMED', updatedAt: sql`now()` }).where(eq(designs.id, designId));

        return { status: 'OK' };
    });
}
