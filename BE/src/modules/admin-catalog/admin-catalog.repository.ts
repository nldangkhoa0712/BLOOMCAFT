import { and, asc, count, desc, eq, ilike, inArray, isNull, ne, or, sql, type SQL } from 'drizzle-orm';
import { db } from '../../configs/db';
import {
    categoriesInCatalog,
    productCategoriesInCatalog,
    productImagesInCatalog,
    productsInCatalog,
} from '../../db/drizzle/schema';
import type { StoredImage } from '../../utils/image-storage';
import {
    MAX_PRODUCT_IMAGES,
    type AdminProductListQuery,
    type CreateCategoryInput,
    type UpdateCategoryInput,
} from './admin-catalog.schema';

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

const now = (): string => new Date().toISOString();

// ---------- Categories ----------

const categoryColumns = {
    id: categoriesInCatalog.id,
    name: categoriesInCatalog.name,
    slug: categoriesInCatalog.slug,
    description: categoriesInCatalog.description,
    parentId: categoriesInCatalog.parentId,
    isActive: categoriesInCatalog.isActive,
    createdAt: categoriesInCatalog.createdAt,
    updatedAt: categoriesInCatalog.updatedAt,
};

export async function findAllCategories() {
    return db.select(categoryColumns).from(categoriesInCatalog).orderBy(asc(categoriesInCatalog.name));
}

export async function findCategoryById(id: string) {
    const [category] = await db
        .select(categoryColumns)
        .from(categoriesInCatalog)
        .where(eq(categoriesInCatalog.id, id))
        .limit(1);
    return category ?? null;
}

export async function insertCategory(values: CreateCategoryInput & { slug: string }) {
    const [category] = await db
        .insert(categoriesInCatalog)
        .values({
            name: values.name,
            slug: values.slug,
            description: values.description ?? null,
            parentId: values.parentId ?? null,
            isActive: values.isActive ?? true,
        })
        .returning(categoryColumns);
    return category!;
}

export async function updateCategory(id: string, values: UpdateCategoryInput) {
    const [category] = await db
        .update(categoriesInCatalog)
        .set({ ...values, updatedAt: now() })
        .where(eq(categoriesInCatalog.id, id))
        .returning(categoryColumns);
    return category ?? null;
}

/** Trả true nếu `candidateParentId` chính là `categoryId` hoặc là hậu duệ của nó (sẽ tạo vòng lặp). */
export async function wouldCreateCategoryCycle(categoryId: string, candidateParentId: string): Promise<boolean> {
    let currentId: string | null = candidateParentId;

    for (let depth = 0; depth < 100 && currentId !== null; depth += 1) {
        if (currentId === categoryId) return true;
        const found: { parentId: string | null } | undefined = (
            await db
                .select({ parentId: categoriesInCatalog.parentId })
                .from(categoriesInCatalog)
                .where(eq(categoriesInCatalog.id, currentId))
                .limit(1)
        )[0];
        currentId = found?.parentId ?? null;
    }

    return false;
}

export async function countCategoriesByIds(ids: string[]): Promise<number> {
    if (ids.length === 0) return 0;
    const [row] = await db
        .select({ total: count() })
        .from(categoriesInCatalog)
        .where(inArray(categoriesInCatalog.id, ids));
    return row?.total ?? 0;
}

// ---------- Products ----------

const productColumns = {
    id: productsInCatalog.id,
    sku: productsInCatalog.sku,
    name: productsInCatalog.name,
    slug: productsInCatalog.slug,
    description: productsInCatalog.description,
    price: productsInCatalog.sellingPrice,
    status: productsInCatalog.status,
    createdAt: productsInCatalog.createdAt,
    updatedAt: productsInCatalog.updatedAt,
};

export async function findAdminProducts(query: AdminProductListQuery) {
    const conditions: SQL[] = [isNull(productsInCatalog.deletedAt)];

    if (query.status) conditions.push(eq(productsInCatalog.status, query.status));

    if (query.search) {
        const pattern = `%${query.search}%`;
        const searchCondition = or(ilike(productsInCatalog.name, pattern), ilike(productsInCatalog.sku, pattern));
        if (searchCondition) conditions.push(searchCondition);
    }

    const where = and(...conditions);

    const [[totalRow], rows] = await Promise.all([
        db.select({ total: count() }).from(productsInCatalog).where(where),
        db
            .select({
                ...productColumns,
                primaryImageUrl: productImagesInCatalog.secureUrl,
                primaryImageAlt: productImagesInCatalog.altText,
            })
            .from(productsInCatalog)
            .leftJoin(
                productImagesInCatalog,
                and(
                    eq(productImagesInCatalog.productId, productsInCatalog.id),
                    eq(productImagesInCatalog.isPrimary, true),
                ),
            )
            .where(where)
            .orderBy(desc(productsInCatalog.createdAt), asc(productsInCatalog.id))
            .limit(query.limit)
            .offset((query.page - 1) * query.limit),
    ]);

    return {
        total: totalRow?.total ?? 0,
        products: rows.map(({ primaryImageUrl, primaryImageAlt, ...product }) => ({
            ...product,
            primaryImage: primaryImageUrl ? { secureUrl: primaryImageUrl, altText: primaryImageAlt } : null,
        })),
    };
}

export async function findImagesByProductId(productId: string) {
    return db
        .select({
            id: productImagesInCatalog.id,
            secureUrl: productImagesInCatalog.secureUrl,
            altText: productImagesInCatalog.altText,
            sortOrder: productImagesInCatalog.sortOrder,
            isPrimary: productImagesInCatalog.isPrimary,
        })
        .from(productImagesInCatalog)
        .where(eq(productImagesInCatalog.productId, productId))
        .orderBy(desc(productImagesInCatalog.isPrimary), asc(productImagesInCatalog.sortOrder));
}

export async function findAdminProductById(id: string) {
    const [product] = await db
        .select(productColumns)
        .from(productsInCatalog)
        .where(and(eq(productsInCatalog.id, id), isNull(productsInCatalog.deletedAt)))
        .limit(1);

    if (!product) return null;

    const [images, categoryRows] = await Promise.all([
        findImagesByProductId(id),
        db
            .select({ categoryId: productCategoriesInCatalog.categoryId })
            .from(productCategoriesInCatalog)
            .where(eq(productCategoriesInCatalog.productId, id)),
    ]);

    return { ...product, images, categoryIds: categoryRows.map((row) => row.categoryId) };
}

async function replaceProductCategories(tx: Tx, productId: string, categoryIds: string[]): Promise<void> {
    await tx.delete(productCategoriesInCatalog).where(eq(productCategoriesInCatalog.productId, productId));
    if (categoryIds.length > 0) {
        await tx
            .insert(productCategoriesInCatalog)
            .values(categoryIds.map((categoryId) => ({ productId, categoryId })));
    }
}

export interface ProductWriteValues {
    sku: string;
    name: string;
    slug: string;
    description: string | null;
    price: string;
    status: 'DRAFT' | 'ACTIVE' | 'INACTIVE';
}

export async function insertProduct(values: ProductWriteValues, categoryIds: string[]): Promise<string> {
    return db.transaction(async (tx) => {
        const [product] = await tx
            .insert(productsInCatalog)
            .values({
                sku: values.sku,
                name: values.name,
                slug: values.slug,
                description: values.description,
                sellingPrice: values.price,
                status: values.status,
            })
            .returning({ id: productsInCatalog.id });

        await replaceProductCategories(tx, product!.id, categoryIds);
        return product!.id;
    });
}

export async function updateProduct(
    id: string,
    values: Partial<ProductWriteValues>,
    categoryIds: string[] | undefined,
): Promise<boolean> {
    return db.transaction(async (tx) => {
        const { price, ...rest } = values;
        const [product] = await tx
            .update(productsInCatalog)
            .set({ ...rest, ...(price !== undefined ? { sellingPrice: price } : {}), updatedAt: now() })
            .where(and(eq(productsInCatalog.id, id), isNull(productsInCatalog.deletedAt)))
            .returning({ id: productsInCatalog.id });

        if (!product) return false;
        if (categoryIds) await replaceProductCategories(tx, id, categoryIds);
        return true;
    });
}

export async function productExists(id: string): Promise<boolean> {
    const [row] = await db
        .select({ id: productsInCatalog.id })
        .from(productsInCatalog)
        .where(and(eq(productsInCatalog.id, id), isNull(productsInCatalog.deletedAt)))
        .limit(1);
    return Boolean(row);
}

// ---------- Product images ----------

async function lockProduct(tx: Tx, productId: string): Promise<boolean> {
    const [row] = await tx
        .select({ id: productsInCatalog.id })
        .from(productsInCatalog)
        .where(and(eq(productsInCatalog.id, productId), isNull(productsInCatalog.deletedAt)))
        .for('update')
        .limit(1);
    return Boolean(row);
}

export type InsertImageResult =
    | { status: 'PRODUCT_NOT_FOUND' }
    | { status: 'LIMIT_REACHED' }
    | { status: 'OK'; image: { id: string; secureUrl: string; altText: string | null; sortOrder: number; isPrimary: boolean } };

export async function insertProductImage(
    productId: string,
    stored: StoredImage,
    altText: string | null,
): Promise<InsertImageResult> {
    return db.transaction(async (tx): Promise<InsertImageResult> => {
        if (!(await lockProduct(tx, productId))) return { status: 'PRODUCT_NOT_FOUND' };

        const [stats] = await tx
            .select({
                total: count(),
                maxSort: sql<number>`coalesce(max(${productImagesInCatalog.sortOrder}), -1)`.mapWith(Number),
            })
            .from(productImagesInCatalog)
            .where(eq(productImagesInCatalog.productId, productId));

        const total = stats?.total ?? 0;
        if (total >= MAX_PRODUCT_IMAGES) return { status: 'LIMIT_REACHED' };

        const [image] = await tx
            .insert(productImagesInCatalog)
            .values({
                productId,
                cloudinaryPublicId: stored.publicId,
                secureUrl: stored.secureUrl,
                altText,
                sortOrder: (stats?.maxSort ?? -1) + 1,
                isPrimary: total === 0,
            })
            .returning({
                id: productImagesInCatalog.id,
                secureUrl: productImagesInCatalog.secureUrl,
                altText: productImagesInCatalog.altText,
                sortOrder: productImagesInCatalog.sortOrder,
                isPrimary: productImagesInCatalog.isPrimary,
            });

        return { status: 'OK', image: image! };
    });
}

export async function findProductImage(productId: string, imageId: string) {
    const [image] = await db
        .select({
            id: productImagesInCatalog.id,
            cloudinaryPublicId: productImagesInCatalog.cloudinaryPublicId,
            isPrimary: productImagesInCatalog.isPrimary,
        })
        .from(productImagesInCatalog)
        .where(and(eq(productImagesInCatalog.id, imageId), eq(productImagesInCatalog.productId, productId)))
        .limit(1);
    return image ?? null;
}

/** Xóa dòng DB; nếu là ảnh chính thì ảnh có sort_order nhỏ nhất còn lại được thăng làm ảnh chính. */
export async function deleteProductImageRow(productId: string, imageId: string): Promise<boolean> {
    return db.transaction(async (tx) => {
        if (!(await lockProduct(tx, productId))) return false;

        const [deleted] = await tx
            .delete(productImagesInCatalog)
            .where(and(eq(productImagesInCatalog.id, imageId), eq(productImagesInCatalog.productId, productId)))
            .returning({ isPrimary: productImagesInCatalog.isPrimary });

        if (!deleted) return false;

        if (deleted.isPrimary) {
            const [next] = await tx
                .select({ id: productImagesInCatalog.id })
                .from(productImagesInCatalog)
                .where(eq(productImagesInCatalog.productId, productId))
                .orderBy(asc(productImagesInCatalog.sortOrder), asc(productImagesInCatalog.createdAt))
                .limit(1);

            if (next) {
                await tx
                    .update(productImagesInCatalog)
                    .set({ isPrimary: true })
                    .where(eq(productImagesInCatalog.id, next.id));
            }
        }

        return true;
    });
}

export async function updateProductImage(
    productId: string,
    imageId: string,
    changes: { altText?: string | null; makePrimary?: boolean },
): Promise<boolean> {
    return db.transaction(async (tx) => {
        if (!(await lockProduct(tx, productId))) return false;

        const [existing] = await tx
            .select({ id: productImagesInCatalog.id })
            .from(productImagesInCatalog)
            .where(and(eq(productImagesInCatalog.id, imageId), eq(productImagesInCatalog.productId, productId)))
            .limit(1);
        if (!existing) return false;

        if (changes.makePrimary) {
            await tx
                .update(productImagesInCatalog)
                .set({ isPrimary: false })
                .where(
                    and(
                        eq(productImagesInCatalog.productId, productId),
                        ne(productImagesInCatalog.id, imageId),
                        eq(productImagesInCatalog.isPrimary, true),
                    ),
                );
        }

        const set: { altText?: string | null; isPrimary?: boolean } = {};
        if (changes.altText !== undefined) set.altText = changes.altText;
        if (changes.makePrimary) set.isPrimary = true;

        if (Object.keys(set).length > 0) {
            await tx.update(productImagesInCatalog).set(set).where(eq(productImagesInCatalog.id, imageId));
        }

        return true;
    });
}

export type ReorderResult = 'OK' | 'PRODUCT_NOT_FOUND' | 'IMAGE_SET_MISMATCH';

export async function reorderProductImages(productId: string, imageIds: string[]): Promise<ReorderResult> {
    return db.transaction(async (tx): Promise<ReorderResult> => {
        if (!(await lockProduct(tx, productId))) return 'PRODUCT_NOT_FOUND';

        const existing = await tx
            .select({ id: productImagesInCatalog.id })
            .from(productImagesInCatalog)
            .where(eq(productImagesInCatalog.productId, productId));

        const existingIds = new Set(existing.map((row) => row.id));
        if (existingIds.size !== imageIds.length || imageIds.some((id) => !existingIds.has(id))) {
            return 'IMAGE_SET_MISMATCH';
        }

        for (const [index, id] of imageIds.entries()) {
            await tx.update(productImagesInCatalog).set({ sortOrder: index }).where(eq(productImagesInCatalog.id, id));
        }

        return 'OK';
    });
}
