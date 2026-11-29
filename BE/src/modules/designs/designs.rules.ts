import { randomInt } from 'node:crypto';
import { fromThousandths, hasAtMostDecimals, toThousandths } from '../admin-ingredients/admin-ingredients.rules';
import { MAX_RECIPE_ITEMS, lineCostMinor } from '../admin-recipes/admin-recipes.rules';
import { vietnamToday } from '../orders/orders.rules';

/** Công thêm cố định (VND) và hệ số lợi nhuận. Giá dự kiến làm tròn lên bội số 1.000đ. */
export const LABOR_COST_MINOR = 50_000 * 100;
export const MARKUP_NUMERATOR = 13;
export const MARKUP_DENOMINATOR = 10;
export const PRICE_ROUNDING_MINOR = 1_000 * 100;

/** Số phương án tối đa một lần tạo, số nguyên liệu ứng viên gửi cho AI theo từng loại. */
export const MAX_PROPOSALS = 3;
export const CANDIDATE_LIMITS = { FLOWER: 36, WRAPPING: 12, ACCESSORY: 12 } as const;

export const MAX_ITEM_QUANTITY = 999;

export const DESIGN_STATUSES = ['DRAFT', 'GENERATED', 'CONFIRMED'] as const;
export const VERSION_STATUSES = ['PROPOSED', 'SELECTED', 'REJECTED'] as const;

/** Giá dự kiến = (nguyên liệu + công) x 1,3, làm tròn lên bội số 1.000đ. Toàn bộ tính bằng đơn vị nhỏ (x100). */
export function sellingPriceMinor(materialMinor: number): number {
    const raw = ((materialMinor + LABOR_COST_MINOR) * MARKUP_NUMERATOR) / MARKUP_DENOMINATOR;
    return Math.ceil(raw / PRICE_ROUNDING_MINOR) * PRICE_ROUNDING_MINOR;
}

/** Giá thấp nhất có thể bán: bó không có nguyên liệu vẫn tốn công. Ngân sách dưới mức này không thể đạt. */
export const MIN_BUDGET_MINOR = sellingPriceMinor(0);

export const isBudgetTooLow = (budgetMinor: number | null): boolean => budgetMinor !== null && budgetMinor < MIN_BUDGET_MINOR;

/** Dấu vân tay của một phương án (id + số lượng, không phụ thuộc thứ tự) để phát hiện phương án trùng. */
export function proposalSignature(items: ReadonlyArray<{ ingredientId: string; quantity: number }>): string {
    return items
        .map((item) => `${item.ingredientId}:${toThousandths(item.quantity)}`)
        .sort()
        .join('|');
}

export interface Candidate {
    id: string;
    code: string;
    name: string;
    ingredientType: 'FLOWER' | 'WRAPPING' | 'ACCESSORY';
    color: string | null;
    unit: string;
    unitCost: string;
    availableQty: string;
}

export interface RawProposalItem {
    ingredientId: string;
    quantity: number;
}

export interface RawProposal {
    title: string;
    explanation: string;
    items: RawProposalItem[];
}

export type RejectReason =
    | 'NO_ITEMS'
    | 'TOO_MANY_ITEMS'
    | 'UNKNOWN_INGREDIENT'
    | 'DUPLICATE_INGREDIENT'
    | 'INVALID_QUANTITY'
    | 'NO_FLOWER'
    | 'INSUFFICIENT_STOCK'
    | 'OVER_BUDGET'
    | 'DUPLICATE_PROPOSAL';

export interface EvaluatedItem {
    ingredientId: string;
    quantity: number;
    unitCost: string;
    lineCostMinor: number;
}

export type EvaluationResult =
    | {
          ok: true;
          items: EvaluatedItem[];
          materialMinor: number;
          laborMinor: number;
          sellingMinor: number;
      }
    | { ok: false; reason: RejectReason; ingredientId?: string };

/** Hoa và phụ kiện đếm theo cái (số nguyên); vật liệu gói (giấy, ruy băng) cho phép số lẻ tối đa 3 chữ số. */
function isValidQuantity(quantity: number, type: Candidate['ingredientType']): boolean {
    if (!Number.isFinite(quantity) || quantity <= 0 || quantity > MAX_ITEM_QUANTITY) return false;
    if (type === 'WRAPPING') return hasAtMostDecimals(quantity, 3) && toThousandths(quantity) > 0;
    return Number.isInteger(quantity);
}

/**
 * Kiểm tra một phương án do AI đề xuất. BE là bên quyết định: id phải thuộc danh sách ứng viên đã gửi,
 * số lượng hợp lệ theo loại, tồn khả dụng đủ, có ít nhất một hoa và giá dự kiến không vượt ngân sách.
 * Chi phí và giá luôn do BE tính, AI không cung cấp giá.
 */
export function evaluateProposal(
    proposal: RawProposal,
    candidates: ReadonlyMap<string, Candidate>,
    budgetMinor: number | null,
): EvaluationResult {
    if (proposal.items.length === 0) return { ok: false, reason: 'NO_ITEMS' };
    if (proposal.items.length > MAX_RECIPE_ITEMS) return { ok: false, reason: 'TOO_MANY_ITEMS' };

    const seen = new Set<string>();
    const items: EvaluatedItem[] = [];
    let hasFlower = false;

    for (const item of proposal.items) {
        const candidate = candidates.get(item.ingredientId);
        if (!candidate) return { ok: false, reason: 'UNKNOWN_INGREDIENT', ingredientId: item.ingredientId };
        if (seen.has(item.ingredientId)) {
            return { ok: false, reason: 'DUPLICATE_INGREDIENT', ingredientId: item.ingredientId };
        }
        seen.add(item.ingredientId);

        if (!isValidQuantity(item.quantity, candidate.ingredientType)) {
            return { ok: false, reason: 'INVALID_QUANTITY', ingredientId: item.ingredientId };
        }
        if (toThousandths(item.quantity) > toThousandths(candidate.availableQty)) {
            return { ok: false, reason: 'INSUFFICIENT_STOCK', ingredientId: item.ingredientId };
        }

        if (candidate.ingredientType === 'FLOWER') hasFlower = true;
        items.push({
            ingredientId: item.ingredientId,
            quantity: Number(fromThousandths(toThousandths(item.quantity))),
            unitCost: candidate.unitCost,
            lineCostMinor: lineCostMinor(item.quantity, candidate.unitCost),
        });
    }

    if (!hasFlower) return { ok: false, reason: 'NO_FLOWER' };

    const materialMinor = items.reduce((sum, item) => sum + item.lineCostMinor, 0);
    const sellingMinor = sellingPriceMinor(materialMinor);
    if (budgetMinor !== null && sellingMinor > budgetMinor) return { ok: false, reason: 'OVER_BUDGET' };

    return { ok: true, items, materialMinor, laborMinor: LABOR_COST_MINOR, sellingMinor };
}

/** Bỏ O, 0, I, 1 để mã không bị đọc nhầm (giống mã đơn). */
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const RECIPE_CODE_MAX_ATTEMPTS = 5;

/** Mã công thức AI `AI-YYMMDD-XXXXXX` theo ngày hiện tại ở giờ Việt Nam. */
export function generateAiRecipeCode(now: Date, pick: (size: number) => number = randomInt): string {
    const [year, month, day] = vietnamToday(now).split('-') as [string, string, string];
    const suffix = Array.from({ length: 6 }, () => CODE_ALPHABET[pick(CODE_ALPHABET.length)]).join('');
    return `AI-${year.slice(2)}${month}${day}-${suffix}`;
}

export const canRegenerate = (status: string): boolean => status !== 'CONFIRMED';
export const canSelectVersion = (designStatus: string): boolean => designStatus !== 'CONFIRMED';

/** Lấy tối đa N ứng viên theo loại, ưu tiên nguyên liệu trùng màu khách chọn. */
export function colorMatches(color: string | null, preferred: readonly string[]): boolean {
    if (!color) return false;
    const normalized = color.trim().toLowerCase();
    return preferred.some((item) => {
        const wanted = item.trim().toLowerCase();
        return wanted.length > 0 && (normalized.includes(wanted) || wanted.includes(normalized));
    });
}
