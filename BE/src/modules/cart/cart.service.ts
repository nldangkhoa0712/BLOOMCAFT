import { ApiError } from '../../utils/api-error';
import * as repository from './cart.repository';
import type { CartLineRow, CartWriteResult } from './cart.repository';
import {
    availableQuantity,
    maxPurchasableQuantity,
    resolveLineStatus,
    type CartLineStatus,
} from './cart.rules';

export interface CartItemView {
    productId: string;
    name: string;
    slug: string;
    price: string;
    quantity: number;
    lineTotal: string;
    image: { secureUrl: string; altText: string | null } | null;
    availableQuantity: number;
    maxQuantity: number;
    status: CartLineStatus;
}

export interface CartView {
    items: CartItemView[];
    itemCount: number;
    subtotal: string;
    hasIssues: boolean;
}

/** VND dùng numeric(14,2): tính bằng đơn vị nhỏ (x100) để tránh sai số số thực khi cộng. */
const toMinor = (value: string): number => Math.round(Number(value) * 100);
const fromMinor = (value: number): string => (value / 100).toFixed(2);

export function buildCartView(rows: CartLineRow[]): CartView {
    const items = rows.map((row): CartItemView => {
        const available = availableQuantity(row.onHandQty, row.reservedQty);
        const status = resolveLineStatus({ productActive: row.productActive, available, quantity: row.quantity });

        return {
            productId: row.productId,
            name: row.name,
            slug: row.slug,
            price: row.price,
            quantity: row.quantity,
            lineTotal: fromMinor(toMinor(row.price) * row.quantity),
            image: row.imageUrl ? { secureUrl: row.imageUrl, altText: row.imageAlt } : null,
            availableQuantity: row.productActive ? available : 0,
            maxQuantity: row.productActive ? maxPurchasableQuantity(available) : 0,
            status,
        };
    });

    const subtotalMinor = rows.reduce((sum, row) => sum + toMinor(row.price) * row.quantity, 0);

    return {
        items,
        itemCount: rows.reduce((sum, row) => sum + row.quantity, 0),
        subtotal: fromMinor(subtotalMinor),
        hasIssues: items.some((item) => item.status !== 'OK'),
    };
}

function assertWritten(result: CartWriteResult): void {
    switch (result.status) {
        case 'OK':
            return;
        case 'PRODUCT_NOT_FOUND':
            throw new ApiError(404, 'PRODUCT_NOT_FOUND', 'Không tìm thấy sản phẩm');
        case 'PRODUCT_UNAVAILABLE':
            throw new ApiError(422, 'PRODUCT_UNAVAILABLE', 'Sản phẩm hiện không còn được bán');
        case 'CART_ITEM_NOT_FOUND':
            throw new ApiError(404, 'CART_ITEM_NOT_FOUND', 'Sản phẩm không có trong giỏ hàng');
        case 'OUT_OF_STOCK':
            throw new ApiError(422, 'OUT_OF_STOCK', 'Sản phẩm đã hết hàng');
        case 'QUANTITY_EXCEEDS_LIMIT':
            throw new ApiError(
                422,
                'QUANTITY_EXCEEDS_LIMIT',
                `Chỉ có thể đặt tối đa ${result.maxQuantity} sản phẩm này`,
                { maxQuantity: result.maxQuantity },
            );
    }
}

export async function getCart(userId: string): Promise<CartView> {
    return buildCartView(await repository.findCartLines(userId));
}

export async function addItem(userId: string, productId: string, quantity: number): Promise<CartView> {
    assertWritten(await repository.addCartItem(userId, productId, quantity));
    return getCart(userId);
}

export async function setItemQuantity(userId: string, productId: string, quantity: number): Promise<CartView> {
    assertWritten(await repository.setCartItemQuantity(userId, productId, quantity));
    return getCart(userId);
}

export async function removeItem(userId: string, productId: string): Promise<CartView> {
    // Xóa dòng không tồn tại coi như đã đạt kết quả mong muốn (idempotent).
    await repository.removeCartItem(userId, productId);
    return getCart(userId);
}

export async function clearCart(userId: string): Promise<CartView> {
    await repository.clearCart(userId);
    return getCart(userId);
}
