import { and, asc, eq, isNull } from 'drizzle-orm';
import { db } from '../../configs/db';
import {
    cartItemsInCommerce,
    cartsInCommerce,
    finishedGoodsInventoryInInventory,
    productImagesInCatalog,
    productsInCatalog,
} from '../../db/drizzle/schema';
import { availableQuantity, maxPurchasableQuantity } from './cart.rules';

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

const now = (): string => new Date().toISOString();

export interface CartLineRow {
    productId: string;
    name: string;
    slug: string;
    price: string;
    productActive: boolean;
    quantity: number;
    onHandQty: number | null;
    reservedQty: number | null;
    imageUrl: string | null;
    imageAlt: string | null;
}

export async function findCartLines(userId: string): Promise<CartLineRow[]> {
    const rows = await db
        .select({
            productId: productsInCatalog.id,
            name: productsInCatalog.name,
            slug: productsInCatalog.slug,
            price: productsInCatalog.sellingPrice,
            status: productsInCatalog.status,
            deletedAt: productsInCatalog.deletedAt,
            quantity: cartItemsInCommerce.quantity,
            onHandQty: finishedGoodsInventoryInInventory.onHandQty,
            reservedQty: finishedGoodsInventoryInInventory.reservedQty,
            imageUrl: productImagesInCatalog.secureUrl,
            imageAlt: productImagesInCatalog.altText,
        })
        .from(cartsInCommerce)
        .innerJoin(cartItemsInCommerce, eq(cartItemsInCommerce.cartId, cartsInCommerce.id))
        .innerJoin(productsInCatalog, eq(productsInCatalog.id, cartItemsInCommerce.productId))
        .leftJoin(
            finishedGoodsInventoryInInventory,
            eq(finishedGoodsInventoryInInventory.productId, productsInCatalog.id),
        )
        .leftJoin(
            productImagesInCatalog,
            and(eq(productImagesInCatalog.productId, productsInCatalog.id), eq(productImagesInCatalog.isPrimary, true)),
        )
        .where(eq(cartsInCommerce.userId, userId))
        .orderBy(asc(cartItemsInCommerce.createdAt), asc(cartItemsInCommerce.id));

    return rows.map((row) => ({
        productId: row.productId,
        name: row.name,
        slug: row.slug,
        price: row.price,
        productActive: row.status === 'ACTIVE' && row.deletedAt === null,
        quantity: row.quantity,
        onHandQty: row.onHandQty,
        reservedQty: row.reservedQty,
        imageUrl: row.imageUrl,
        imageAlt: row.imageAlt,
    }));
}

/** Tạo giỏ nếu chưa có rồi khóa dòng giỏ để các thao tác của cùng một người dùng chạy tuần tự. */
async function lockCart(tx: Tx, userId: string): Promise<string> {
    await tx.insert(cartsInCommerce).values({ userId }).onConflictDoNothing({ target: cartsInCommerce.userId });

    const [cart] = await tx
        .select({ id: cartsInCommerce.id })
        .from(cartsInCommerce)
        .where(eq(cartsInCommerce.userId, userId))
        .for('update')
        .limit(1);

    return cart!.id;
}

async function findProductStock(tx: Tx, productId: string) {
    const [row] = await tx
        .select({
            status: productsInCatalog.status,
            deletedAt: productsInCatalog.deletedAt,
            onHandQty: finishedGoodsInventoryInInventory.onHandQty,
            reservedQty: finishedGoodsInventoryInInventory.reservedQty,
        })
        .from(productsInCatalog)
        .leftJoin(
            finishedGoodsInventoryInInventory,
            eq(finishedGoodsInventoryInInventory.productId, productsInCatalog.id),
        )
        .where(and(eq(productsInCatalog.id, productId), isNull(productsInCatalog.deletedAt)))
        .limit(1);

    if (!row) return null;
    return {
        active: row.status === 'ACTIVE',
        available: availableQuantity(row.onHandQty, row.reservedQty),
    };
}

export type CartWriteResult =
    | { status: 'OK' }
    | { status: 'PRODUCT_NOT_FOUND' }
    | { status: 'PRODUCT_UNAVAILABLE' }
    | { status: 'CART_ITEM_NOT_FOUND' }
    | { status: 'OUT_OF_STOCK' }
    | { status: 'QUANTITY_EXCEEDS_LIMIT'; maxQuantity: number };

function checkTargetQuantity(target: number, available: number): CartWriteResult {
    if (available <= 0) return { status: 'OUT_OF_STOCK' };

    const maxQuantity = maxPurchasableQuantity(available);
    if (target > maxQuantity) return { status: 'QUANTITY_EXCEEDS_LIMIT', maxQuantity };

    return { status: 'OK' };
}

/** Cộng thêm `quantity` vào dòng giỏ (tạo dòng mới nếu chưa có). */
export async function addCartItem(userId: string, productId: string, quantity: number): Promise<CartWriteResult> {
    return db.transaction(async (tx): Promise<CartWriteResult> => {
        const cartId = await lockCart(tx, userId);

        const stock = await findProductStock(tx, productId);
        if (!stock || !stock.active) return { status: 'PRODUCT_NOT_FOUND' };

        const [existing] = await tx
            .select({ quantity: cartItemsInCommerce.quantity })
            .from(cartItemsInCommerce)
            .where(and(eq(cartItemsInCommerce.cartId, cartId), eq(cartItemsInCommerce.productId, productId)))
            .limit(1);

        const target = (existing?.quantity ?? 0) + quantity;
        const check = checkTargetQuantity(target, stock.available);
        if (check.status !== 'OK') return check;

        await tx
            .insert(cartItemsInCommerce)
            .values({ cartId, productId, quantity: target })
            .onConflictDoUpdate({
                target: [cartItemsInCommerce.cartId, cartItemsInCommerce.productId],
                set: { quantity: target, updatedAt: now() },
            });

        return { status: 'OK' };
    });
}

/** Đặt số lượng tuyệt đối cho một dòng đã có trong giỏ. */
export async function setCartItemQuantity(
    userId: string,
    productId: string,
    quantity: number,
): Promise<CartWriteResult> {
    return db.transaction(async (tx): Promise<CartWriteResult> => {
        const cartId = await lockCart(tx, userId);

        const [existing] = await tx
            .select({ id: cartItemsInCommerce.id })
            .from(cartItemsInCommerce)
            .where(and(eq(cartItemsInCommerce.cartId, cartId), eq(cartItemsInCommerce.productId, productId)))
            .limit(1);
        if (!existing) return { status: 'CART_ITEM_NOT_FOUND' };

        const stock = await findProductStock(tx, productId);
        if (!stock || !stock.active) return { status: 'PRODUCT_UNAVAILABLE' };

        const check = checkTargetQuantity(quantity, stock.available);
        if (check.status !== 'OK') return check;

        await tx
            .update(cartItemsInCommerce)
            .set({ quantity, updatedAt: now() })
            .where(eq(cartItemsInCommerce.id, existing.id));

        return { status: 'OK' };
    });
}

export async function removeCartItem(userId: string, productId: string): Promise<boolean> {
    return db.transaction(async (tx) => {
        const cartId = await lockCart(tx, userId);
        const removed = await tx
            .delete(cartItemsInCommerce)
            .where(and(eq(cartItemsInCommerce.cartId, cartId), eq(cartItemsInCommerce.productId, productId)))
            .returning({ id: cartItemsInCommerce.id });
        return removed.length > 0;
    });
}

export async function clearCart(userId: string): Promise<void> {
    await db.transaction(async (tx) => {
        const cartId = await lockCart(tx, userId);
        await tx.delete(cartItemsInCommerce).where(eq(cartItemsInCommerce.cartId, cartId));
    });
}
