/** Số lượng tối đa của một dòng trong giỏ. */
export const MAX_CART_LINE_QUANTITY = 20;

/** Tồn khả dụng = tồn thực tế trừ phần đã giữ chỗ; không bao giờ âm, sản phẩm chưa có dòng tồn kho = 0. */
export function availableQuantity(onHand: number | null | undefined, reserved: number | null | undefined): number {
    return Math.max(0, (onHand ?? 0) - (reserved ?? 0));
}

/** Số lượng tối đa được phép đặt cho một dòng, theo tồn khả dụng và giới hạn mỗi dòng. */
export function maxPurchasableQuantity(available: number): number {
    return Math.min(MAX_CART_LINE_QUANTITY, Math.max(0, available));
}

export type CartLineStatus = 'OK' | 'UNAVAILABLE' | 'OUT_OF_STOCK' | 'INSUFFICIENT_STOCK';

export function resolveLineStatus(input: {
    productActive: boolean;
    available: number;
    quantity: number;
}): CartLineStatus {
    if (!input.productActive) return 'UNAVAILABLE';
    if (input.available <= 0) return 'OUT_OF_STOCK';
    if (input.quantity > maxPurchasableQuantity(input.available)) return 'INSUFFICIENT_STOCK';
    return 'OK';
}
