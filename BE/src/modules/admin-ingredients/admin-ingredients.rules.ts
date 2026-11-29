export const INGREDIENT_TYPES = ['FLOWER', 'WRAPPING', 'ACCESSORY'] as const;
export type IngredientType = (typeof INGREDIENT_TYPES)[number];

/** Giới hạn số lượng cho một lần nhập hoặc một lần kiểm kê nguyên liệu (cột `numeric(12,3)`). */
export const MAX_INGREDIENT_QUANTITY = 999_999;

/** Số lượng nguyên liệu có tối đa 3 chữ số thập phân; tính bằng đơn vị nghìn (số nguyên) để tránh sai số số thực. */
export const toThousandths = (value: string | number): number => Math.round(Number(value) * 1000);
export const fromThousandths = (value: number): string => (value / 1000).toFixed(3);

export function hasAtMostDecimals(value: number, decimals: number): boolean {
    const factor = 10 ** decimals;
    return Math.abs(value * factor - Math.round(value * factor)) < 1e-6;
}

/** Chuẩn hóa chuỗi `numeric` từ DB (ví dụ `"12.5"`, `"0"`) về đúng 3 chữ số thập phân. */
export function normalizeQuantity(value: string | number): string {
    return fromThousandths(toThousandths(value));
}

/** Tồn khả dụng = tồn thực tế trừ phần giữ chỗ, không âm. */
export function availableQuantity(onHand: string | number, reserved: string | number): string {
    return fromThousandths(Math.max(0, toThousandths(onHand) - toThousandths(reserved)));
}

export function adjustmentDelta(currentOnHand: string | number, targetOnHand: number): string {
    return fromThousandths(toThousandths(targetOnHand) - toThousandths(currentOnHand));
}

export function canSetOnHandTo(reserved: string | number, targetOnHand: number): boolean {
    return toThousandths(targetOnHand) >= toThousandths(reserved);
}
