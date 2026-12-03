import { fromThousandths, toThousandths } from '../admin-ingredients/admin-ingredients.rules';

export interface DesignOrderLine {
    ingredientId: string;
    code: string;
    name: string;
    unit: string;
    active: boolean;
    /** Số lượng trong công thức (`numeric(12,3)`). */
    quantity: string;
    unitCostSnapshot: string;
    /** Tồn thực tế và phần đang giữ chỗ hiện tại; thiếu dòng tồn thì coi là 0. */
    onHandQty: string;
    reservedQty: string;
}

export interface IngredientIssue {
    ingredientId: string;
    name: string;
    unit: string;
    requiredQuantity: string;
    availableQuantity: string;
    status: 'UNAVAILABLE' | 'INSUFFICIENT';
}

/** Tồn khả dụng của một nguyên liệu, không âm. */
export const availableOf = (line: Pick<DesignOrderLine, 'onHandQty' | 'reservedQty'>): number =>
    Math.max(0, toThousandths(line.onHandQty) - toThousandths(line.reservedQty));

/** Các nguyên liệu của công thức không đủ để làm bó hoa: đã ngừng dùng hoặc tồn khả dụng nhỏ hơn số cần. */
export function findIngredientIssues(lines: readonly DesignOrderLine[]): IngredientIssue[] {
    const issues: IngredientIssue[] = [];

    for (const line of lines) {
        const available = line.active ? availableOf(line) : 0;
        const status = !line.active ? 'UNAVAILABLE' : available < toThousandths(line.quantity) ? 'INSUFFICIENT' : null;
        if (status === null) continue;

        issues.push({
            ingredientId: line.ingredientId,
            name: line.name,
            unit: line.unit,
            requiredQuantity: line.quantity,
            availableQuantity: fromThousandths(available),
            status,
        });
    }

    return issues;
}

/**
 * Bản chụp công thức lưu cùng dòng đơn: đủ để admin biết cần chuẩn bị gì và để đối soát sau này,
 * kể cả khi nguyên liệu hoặc công thức gốc bị đổi.
 */
export function buildRecipeSnapshot(input: {
    designId: string;
    versionId: string;
    recipeId: string;
    recipeCode: string;
    recipeName: string | null;
    materialCost: string | null;
    laborCost: string | null;
    sellingPrice: string;
    /** Lời giải thích của AI, dùng làm hướng dẫn cho florist; đơn cũ không có. */
    explanation?: string | null;
    lines: readonly DesignOrderLine[];
}) {
    return {
        source: 'AI_DESIGN',
        designId: input.designId,
        versionId: input.versionId,
        recipeId: input.recipeId,
        recipeCode: input.recipeCode,
        name: input.recipeName,
        materialCost: input.materialCost,
        laborCost: input.laborCost,
        sellingPrice: input.sellingPrice,
        explanation: input.explanation ?? null,
        items: input.lines.map((line) => ({
            ingredientId: line.ingredientId,
            code: line.code,
            name: line.name,
            unit: line.unit,
            quantity: line.quantity,
            unitCostSnapshot: line.unitCostSnapshot,
        })),
    };
}

/** Chỉ thiết kế đã chốt (phương án đã được chọn) mới đặt mua được. */
export const isOrderableSelection = (designStatus: string, versionStatus: string): boolean =>
    designStatus === 'CONFIRMED' && versionStatus === 'SELECTED';
