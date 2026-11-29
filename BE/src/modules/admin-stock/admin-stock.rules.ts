import { availableQuantity } from '../cart/cart.rules';

/** Giới hạn số lượng cho một lần nhập hoặc một lần kiểm kê thành phẩm. */
export const MAX_STOCK_QUANTITY = 1_000_000;

export { availableQuantity };

/** Phần chênh lệch khi kiểm kê: dương là tăng tồn, âm là giảm tồn, 0 là không đổi. */
export function adjustmentDelta(currentOnHand: number, targetOnHand: number): number {
    return targetOnHand - currentOnHand;
}

/** Tồn thực tế không được thấp hơn phần đang giữ chỗ cho các đơn (ràng buộc `reserved_qty <= on_hand_qty`). */
export function canSetOnHandTo(reservedQty: number, targetOnHand: number): boolean {
    return Number.isInteger(targetOnHand) && targetOnHand >= reservedQty;
}
