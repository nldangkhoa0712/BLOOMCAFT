import { toThousandths } from '../admin-ingredients/admin-ingredients.rules';
import { fromMinor, toMinor } from '../orders/orders.rules';

export const RECIPE_SOURCES = ['STANDARD', 'AI_CUSTOM'] as const;
export type RecipeSource = (typeof RECIPE_SOURCES)[number];

/** Số nguyên liệu tối đa trong một công thức. */
export const MAX_RECIPE_ITEMS = 30;

/** Chỉ công thức do admin tạo (`STANDARD`) mới sửa/xóa được; `AI_CUSTOM` do AI sinh nên chỉ đọc. */
export function isEditableSource(source: string): boolean {
    return source === 'STANDARD';
}

/** Chi phí một dòng = số lượng x đơn giá, tính bằng đơn vị nhỏ (x100) và làm tròn từng dòng để tổng khớp từng dòng. */
export function lineCostMinor(quantity: number | string, unitCost: string): number {
    return Math.round((toThousandths(quantity) * toMinor(unitCost)) / 1000);
}

export function computeMaterialCost(items: Array<{ quantity: number | string; unitCost: string }>): string {
    return fromMinor(items.reduce((sum, item) => sum + lineCostMinor(item.quantity, item.unitCost), 0));
}

export interface FeasibilityLine {
    quantity: number | string;
    availableQty: number | string;
    active: boolean;
}

/** Làm được ngay khi mọi nguyên liệu còn dùng và đủ tồn khả dụng cho số lượng yêu cầu. */
export function isFeasible(lines: FeasibilityLine[]): boolean {
    return lines.every((line) => line.active && toThousandths(line.availableQty) >= toThousandths(line.quantity));
}
