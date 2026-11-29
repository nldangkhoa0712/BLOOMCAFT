import { and, asc, count, desc, eq, ilike, inArray, isNull, ne, or, sql, type SQL } from 'drizzle-orm';
import { db } from '../../configs/db';
import {
    bouquetRecipeItemsInInventory as recipeItems,
    bouquetRecipesInInventory as recipes,
    ingredientsInInventory as ingredients,
    inventoryBalancesInInventory as balances,
    productRecipesInCatalog as productRecipes,
    productsInCatalog as products,
} from '../../db/drizzle/schema';
import { containsPattern } from '../../utils/sql-like';
import type { Tx } from '../addresses/addresses.repository';
import { availableQuantity, fromThousandths, normalizeQuantity, toThousandths } from '../admin-ingredients/admin-ingredients.rules';
import { computeMaterialCost, isEditableSource, isFeasible } from './admin-recipes.rules';
import type {
    CreateRecipeInput,
    RecipeListQuery,
    SetRecipeProductsInput,
    UpdateRecipeInput,
} from './admin-recipes.schema';

export interface RecipeRow {
    id: string;
    recipeCode: string;
    name: string;
    recipeSource: string;
    materialCost: string;
    laborCost: string;
    sellingPrice: string;
    isFeasible: boolean;
    createdAt: string;
}

export interface RecipeListRow extends RecipeRow {
    itemCount: number;
    productCount: number;
}

export interface RecipeItemRow {
    ingredientId: string;
    code: string;
    name: string;
    ingredientType: string;
    unit: string;
    active: boolean;
    quantity: string;
    unitCostSnapshot: string;
    currentUnitCost: string;
    isSubstitution: boolean;
    availableQty: string;
}

export interface RecipeProductRow {
    productId: string;
    sku: string;
    name: string;
    status: string;
    isDefault: boolean;
}

const recipeColumns = {
    id: recipes.id,
    recipeCode: recipes.recipeCode,
    name: recipes.name,
    recipeSource: recipes.recipeSource,
    materialCost: recipes.materialCost,
    laborCost: recipes.laborCost,
    sellingPrice: recipes.sellingPrice,
    isFeasible: recipes.isFeasible,
    createdAt: recipes.createdAt,
};

function buildConditions(query: RecipeListQuery): SQL | undefined {
    const conditions: SQL[] = [];

    if (query.source) conditions.push(eq(recipes.recipeSource, query.source));
    if (query.search) {
        const pattern = containsPattern(query.search);
        const searchCondition = or(ilike(recipes.name, pattern), ilike(recipes.recipeCode, pattern));
        if (searchCondition) conditions.push(searchCondition);
    }

    return conditions.length > 0 ? and(...conditions) : undefined;
}

export async function findRecipesPage(query: RecipeListQuery): Promise<{ rows: RecipeListRow[]; total: number }> {
    const where = buildConditions(query);

    const [totalRow] = await db.select({ total: count() }).from(recipes).where(where);

    const rows = await db
        .select({
            ...recipeColumns,
            itemCount: sql<number>`(select count(*)::int from ${recipeItems} where ${recipeItems.recipeId} = ${recipes.id})`,
            productCount: sql<number>`(select count(*)::int from ${productRecipes} where ${productRecipes.recipeId} = ${recipes.id})`,
        })
        .from(recipes)
        .where(where)
        .orderBy(desc(recipes.createdAt), asc(recipes.id))
        .limit(query.limit)
        .offset((query.page - 1) * query.limit);

    return { rows, total: totalRow?.total ?? 0 };
}

export async function findRecipeDetail(recipeId: string): Promise<{
    recipe: RecipeRow;
    items: RecipeItemRow[];
    products: RecipeProductRow[];
} | null> {
    const [recipe] = await db.select(recipeColumns).from(recipes).where(eq(recipes.id, recipeId)).limit(1);
    if (!recipe) return null;

    const itemRows = await db
        .select({
            ingredientId: ingredients.id,
            code: ingredients.code,
            name: ingredients.name,
            ingredientType: ingredients.ingredientType,
            unit: ingredients.unit,
            active: ingredients.isActive,
            quantity: recipeItems.quantity,
            unitCostSnapshot: recipeItems.unitCostSnapshot,
            currentUnitCost: ingredients.unitCost,
            isSubstitution: recipeItems.isSubstitution,
            onHandQty: sql<string>`coalesce(${balances.onHandQty}, 0)::text`,
            reservedQty: sql<string>`coalesce(${balances.reservedQty}, 0)::text`,
        })
        .from(recipeItems)
        .innerJoin(ingredients, eq(ingredients.id, recipeItems.ingredientId))
        .leftJoin(balances, eq(balances.ingredientId, ingredients.id))
        .where(eq(recipeItems.recipeId, recipeId))
        .orderBy(asc(ingredients.name), asc(ingredients.id));

    const products_ = await db
        .select({
            productId: products.id,
            sku: products.sku,
            name: products.name,
            status: products.status,
            isDefault: productRecipes.isDefault,
        })
        .from(productRecipes)
        .innerJoin(products, eq(products.id, productRecipes.productId))
        .where(eq(productRecipes.recipeId, recipeId))
        .orderBy(asc(products.name), asc(products.id));

    const items = itemRows.map(
        ({ onHandQty, reservedQty, ...item }): RecipeItemRow => ({
            ...item,
            quantity: normalizeQuantity(item.quantity),
            availableQty: availableQuantity(onHandQty, reservedQty),
        }),
    );

    return { recipe, items, products: products_ };
}

interface ResolvedItem {
    ingredientId: string;
    quantity: number;
    isSubstitution: boolean;
    unitCost: string;
    availableQty: string;
    active: boolean;
}

export type ResolveItemsResult =
    | { status: 'OK'; items: ResolvedItem[] }
    | { status: 'INGREDIENT_NOT_FOUND'; ingredientIds: string[] }
    | { status: 'INGREDIENT_INACTIVE'; ingredientIds: string[] };

/** Đọc nguyên liệu của danh sách dòng: phải tồn tại và còn dùng; lấy đơn giá hiện tại và tồn khả dụng. */
async function resolveItems(tx: Tx, input: CreateRecipeInput['items']): Promise<ResolveItemsResult> {
    const ids = input.map((item) => item.ingredientId);

    const rows = await tx
        .select({
            id: ingredients.id,
            unitCost: ingredients.unitCost,
            active: ingredients.isActive,
            onHandQty: sql<string>`coalesce(${balances.onHandQty}, 0)::text`,
            reservedQty: sql<string>`coalesce(${balances.reservedQty}, 0)::text`,
        })
        .from(ingredients)
        .leftJoin(balances, eq(balances.ingredientId, ingredients.id))
        .where(inArray(ingredients.id, ids));
    const byId = new Map(rows.map((row) => [row.id, row]));

    const missing = ids.filter((id) => !byId.has(id));
    if (missing.length > 0) return { status: 'INGREDIENT_NOT_FOUND', ingredientIds: missing };

    const inactive = ids.filter((id) => !byId.get(id)!.active);
    if (inactive.length > 0) return { status: 'INGREDIENT_INACTIVE', ingredientIds: inactive };

    return {
        status: 'OK',
        items: input.map((item) => {
            const row = byId.get(item.ingredientId)!;
            return {
                ingredientId: item.ingredientId,
                quantity: item.quantity,
                isSubstitution: item.isSubstitution,
                unitCost: row.unitCost,
                availableQty: availableQuantity(row.onHandQty, row.reservedQty),
                active: row.active,
            };
        }),
    };
}

async function insertItems(tx: Tx, recipeId: string, items: ResolvedItem[]): Promise<void> {
    await tx.insert(recipeItems).values(
        items.map((item) => ({
            recipeId,
            ingredientId: item.ingredientId,
            quantity: fromThousandths(toThousandths(item.quantity)),
            unitCostSnapshot: item.unitCost,
            isSubstitution: item.isSubstitution,
        })),
    );
}

export type CreateRecipeResult = { status: 'OK'; recipeId: string } | Exclude<ResolveItemsResult, { status: 'OK' }>;

/** Tạo công thức chuẩn: chi phí nguyên liệu do server tính từ đơn giá hiện tại và lưu lại đơn giá từng dòng. Trùng mã ném lỗi unique cho service. */
export async function createRecipe(input: CreateRecipeInput): Promise<CreateRecipeResult> {
    return db.transaction(async (tx): Promise<CreateRecipeResult> => {
        const resolved = await resolveItems(tx, input.items);
        if (resolved.status !== 'OK') return resolved;

        const [created] = await tx
            .insert(recipes)
            .values({
                recipeCode: input.recipeCode,
                name: input.name,
                recipeSource: 'STANDARD',
                materialCost: computeMaterialCost(resolved.items),
                laborCost: input.laborCost.toFixed(2),
                sellingPrice: input.sellingPrice.toFixed(2),
                isFeasible: isFeasible(resolved.items),
            })
            .returning({ id: recipes.id });

        await insertItems(tx, created!.id, resolved.items);
        return { status: 'OK', recipeId: created!.id };
    });
}

export type UpdateRecipeResult =
    | { status: 'OK' }
    | { status: 'RECIPE_NOT_FOUND' }
    | { status: 'RECIPE_READ_ONLY' }
    | Exclude<ResolveItemsResult, { status: 'OK' }>;

/** Sửa công thức chuẩn. Gửi `items` thì thay toàn bộ nguyên liệu và tính lại chi phí, đơn giá từng dòng và khả năng làm được. */
export async function updateRecipe(recipeId: string, input: UpdateRecipeInput): Promise<UpdateRecipeResult> {
    return db.transaction(async (tx): Promise<UpdateRecipeResult> => {
        const [recipe] = await tx
            .select({ id: recipes.id, source: recipes.recipeSource })
            .from(recipes)
            .where(eq(recipes.id, recipeId))
            .for('update')
            .limit(1);
        if (!recipe) return { status: 'RECIPE_NOT_FOUND' };
        if (!isEditableSource(recipe.source)) return { status: 'RECIPE_READ_ONLY' };

        let derived: { materialCost: string; isFeasible: boolean } | null = null;
        if (input.items) {
            const resolved = await resolveItems(tx, input.items);
            if (resolved.status !== 'OK') return resolved;

            await tx.delete(recipeItems).where(eq(recipeItems.recipeId, recipeId));
            await insertItems(tx, recipeId, resolved.items);
            derived = { materialCost: computeMaterialCost(resolved.items), isFeasible: isFeasible(resolved.items) };
        }

        await tx
            .update(recipes)
            .set({
                ...(input.name !== undefined ? { name: input.name } : {}),
                ...(input.laborCost !== undefined ? { laborCost: input.laborCost.toFixed(2) } : {}),
                ...(input.sellingPrice !== undefined ? { sellingPrice: input.sellingPrice.toFixed(2) } : {}),
                ...(derived ?? {}),
            })
            .where(eq(recipes.id, recipeId));

        return { status: 'OK' };
    });
}

export type DeleteRecipeResult =
    | { status: 'OK' }
    | { status: 'RECIPE_NOT_FOUND' }
    | { status: 'RECIPE_READ_ONLY' }
    | { status: 'RECIPE_IN_USE'; productCount: number };

/** Xóa công thức chuẩn chưa gắn với sản phẩm nào. */
export async function deleteRecipe(recipeId: string): Promise<DeleteRecipeResult> {
    return db.transaction(async (tx): Promise<DeleteRecipeResult> => {
        const [recipe] = await tx
            .select({ id: recipes.id, source: recipes.recipeSource })
            .from(recipes)
            .where(eq(recipes.id, recipeId))
            .for('update')
            .limit(1);
        if (!recipe) return { status: 'RECIPE_NOT_FOUND' };
        if (!isEditableSource(recipe.source)) return { status: 'RECIPE_READ_ONLY' };

        const [usage] = await tx
            .select({ total: count() })
            .from(productRecipes)
            .where(eq(productRecipes.recipeId, recipeId));
        if ((usage?.total ?? 0) > 0) return { status: 'RECIPE_IN_USE', productCount: usage!.total };

        await tx.delete(recipeItems).where(eq(recipeItems.recipeId, recipeId));
        await tx.delete(recipes).where(eq(recipes.id, recipeId));
        return { status: 'OK' };
    });
}

export type SetProductsResult =
    | { status: 'OK' }
    | { status: 'RECIPE_NOT_FOUND' }
    | { status: 'PRODUCT_NOT_FOUND'; productIds: string[] };

/**
 * Thay toàn bộ danh sách sản phẩm dùng công thức. Mỗi sản phẩm chỉ có một công thức mặc định:
 * đặt công thức này làm mặc định thì bỏ cờ mặc định của các công thức khác của sản phẩm đó.
 */
export async function setRecipeProducts(recipeId: string, input: SetRecipeProductsInput): Promise<SetProductsResult> {
    return db.transaction(async (tx): Promise<SetProductsResult> => {
        const [recipe] = await tx
            .select({ id: recipes.id })
            .from(recipes)
            .where(eq(recipes.id, recipeId))
            .for('update')
            .limit(1);
        if (!recipe) return { status: 'RECIPE_NOT_FOUND' };

        const productIds = input.products.map((link) => link.productId);

        if (productIds.length > 0) {
            const found = await tx
                .select({ id: products.id })
                .from(products)
                .where(and(inArray(products.id, productIds), isNull(products.deletedAt)));
            const foundIds = new Set(found.map((row) => row.id));
            const missing = productIds.filter((id) => !foundIds.has(id));
            if (missing.length > 0) return { status: 'PRODUCT_NOT_FOUND', productIds: missing };
        }

        // Bỏ các liên kết không còn trong danh sách.
        const keep = productIds.length > 0 ? inArray(productRecipes.productId, productIds) : sql`false`;
        await tx.delete(productRecipes).where(and(eq(productRecipes.recipeId, recipeId), sql`not (${keep})`));

        for (const link of input.products) {
            if (link.isDefault) {
                await tx
                    .update(productRecipes)
                    .set({ isDefault: false })
                    .where(
                        and(
                            eq(productRecipes.productId, link.productId),
                            ne(productRecipes.recipeId, recipeId),
                            eq(productRecipes.isDefault, true),
                        ),
                    );
            }

            await tx
                .insert(productRecipes)
                .values({ productId: link.productId, recipeId, isDefault: link.isDefault })
                .onConflictDoUpdate({
                    target: [productRecipes.productId, productRecipes.recipeId],
                    set: { isDefault: link.isDefault },
                });
        }

        return { status: 'OK' };
    });
}
