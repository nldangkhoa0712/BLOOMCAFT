export const STEP_CODES = ['PREPARING', 'ARRANGING', 'QC', 'READY', 'HANDOVER'] as const;
export type StepCode = (typeof STEP_CODES)[number];

export const STEP_STATUSES = ['PENDING', 'IN_PROGRESS', 'COMPLETED', 'REWORK_REQUIRED'] as const;
export type StepStatus = (typeof STEP_STATUSES)[number];

export const JOURNEY_STATUSES = ['NOT_STARTED', 'IN_PROGRESS', 'QC_PENDING', 'READY', 'COMPLETED', 'CANCELLED'] as const;
export type JourneyStatus = (typeof JOURNEY_STATUSES)[number];

export type QcResult = 'APPROVED' | 'REJECTED';

/** Nhóm công việc trên bảng của florist: mới giao, đang làm, và đã làm xong phần của mình. */
export const WORK_GROUPS = ['NEW', 'DOING', 'DONE'] as const;
export type WorkGroup = (typeof WORK_GROUPS)[number];

export const WORK_GROUP_STATUSES: Record<WorkGroup, readonly JourneyStatus[]> = {
    NEW: ['NOT_STARTED'],
    DOING: ['IN_PROGRESS', 'QC_PENDING'],
    DONE: ['READY', 'COMPLETED'],
};

export const ITEM_TYPES = ['STANDARD', 'CUSTOM'] as const;

/** Bước do florist làm; QC và bàn giao chỉ admin làm. */
export const FLORIST_STEPS: ReadonlySet<StepCode> = new Set<StepCode>(['PREPARING', 'ARRANGING', 'READY']);

export interface RecipeIngredientView {
    ingredientId: string | null;
    code: string | null;
    name: string;
    unit: string;
    quantity: string;
}

export interface RecipeView {
    name: string | null;
    ingredients: RecipeIngredientView[];
    /** "Hướng dẫn" cho florist: lời giải thích của AI lúc thiết kế (đơn cũ có thể không có). */
    instructions: string | null;
}

const asText = (value: unknown): string | null => (typeof value === 'string' && value.trim() !== '' ? value : null);

/**
 * Công thức florist cần làm theo, đọc hoàn toàn từ bản chụp lúc đặt (không join công thức/nguyên liệu sống).
 * Trả `null` nếu dòng đơn không có công thức (sản phẩm thường chỉ lưu sku/slug).
 */
export function toRecipeView(snapshot: unknown): RecipeView | null {
    if (typeof snapshot !== 'object' || snapshot === null) return null;
    const record = snapshot as Record<string, unknown>;
    if (!Array.isArray(record.items) || record.items.length === 0) return null;

    const ingredients: RecipeIngredientView[] = [];
    for (const raw of record.items) {
        if (typeof raw !== 'object' || raw === null) continue;
        const item = raw as Record<string, unknown>;
        const name = asText(item.name);
        const quantity = asText(item.quantity);
        if (name === null || quantity === null) continue;
        ingredients.push({
            ingredientId: asText(item.ingredientId),
            code: asText(item.code),
            name,
            unit: asText(item.unit) ?? '',
            quantity,
        });
    }
    if (ingredients.length === 0) return null;

    return { name: asText(record.name), ingredients, instructions: asText(record.explanation) };
}

/** Trạng thái bước hiển thị cho khách: bước phải làm lại chỉ hiện là đang thực hiện, không lộ kết quả QC. */
export const toCustomerStepStatus = (status: StepStatus): StepStatus =>
    status === 'REWORK_REQUIRED' ? 'IN_PROGRESS' : status;

/** Số ảnh tối đa mỗi bước. */
export const MAX_PHOTOS_PER_STEP = 10;

/** Bước cần có ảnh trước khi hoàn thành: ảnh thành phẩm để QC xem. */
export const PHOTO_REQUIRED_STEP: StepCode = 'ARRANGING';

/**
 * Dòng lịch sử đơn cho sự kiện của hành trình (QC đạt, QC từ chối kèm lý do, sẵn sàng giao, bàn giao).
 * Trả `null` với hành động không cần ghi vào lịch sử đơn.
 */
export function describeJourneyEvent(action: StepAction, unitNumber: number, note: string | null): string | null {
    if (action.type === 'QC') {
        return action.result === 'APPROVED'
            ? `Bó ${unitNumber}: kiểm tra chất lượng đạt`
            : `Bó ${unitNumber}: kiểm tra chất lượng không đạt, cần làm lại. Lý do: ${note ?? ''}`.trim();
    }
    if (action.type === 'COMPLETE' && action.step === 'READY') return `Bó ${unitNumber} đã sẵn sàng giao`;
    if (action.type === 'COMPLETE' && action.step === 'HANDOVER') return `Bó ${unitNumber} đã bàn giao`;
    return null;
}

/**
 * Xoá ảnh: admin luôn được; florist chỉ khi QC chưa duyệt (ảnh thành phẩm đã được duyệt là bằng chứng
 * nên chỉ admin được gỡ).
 */
export function canDeletePhoto(access: { isAdmin: boolean; qcApproved: boolean }): boolean {
    return access.isAdmin || !access.qcApproved;
}

export const sequenceOf = (code: StepCode): number => STEP_CODES.indexOf(code) + 1;

export interface StepState {
    code: StepCode;
    status: StepStatus;
}

export type StepAction =
    | { type: 'START'; step: StepCode }
    | { type: 'COMPLETE'; step: StepCode }
    | { type: 'QC'; result: QcResult };

export type TransitionFailure =
    | 'STEP_NOT_STARTABLE'
    | 'STEP_NOT_COMPLETABLE'
    | 'PREVIOUS_STEP_INCOMPLETE'
    | 'QC_NOT_PENDING'
    | 'JOURNEY_CANCELLED';

export type TransitionPlan =
    | { ok: true; updates: StepState[]; journeyStatus: JourneyStatus }
    | { ok: false; reason: TransitionFailure };

const statusOf = (steps: readonly StepState[], code: StepCode): StepStatus =>
    steps.find((step) => step.code === code)?.status ?? 'PENDING';

/** Trạng thái hành trình suy ra từ các bước, không lưu riêng nên không thể lệch với bước. */
export function deriveJourneyStatus(steps: readonly StepState[]): JourneyStatus {
    if (statusOf(steps, 'HANDOVER') === 'COMPLETED') return 'COMPLETED';
    if (statusOf(steps, 'READY') === 'COMPLETED') return 'READY';
    if (statusOf(steps, 'QC') === 'IN_PROGRESS') return 'QC_PENDING';
    return steps.some((step) => step.status !== 'PENDING') ? 'IN_PROGRESS' : 'NOT_STARTED';
}

/**
 * Máy trạng thái của hành trình. Trả về các bước cần cập nhật và trạng thái hành trình mới, hoặc lý do từ chối.
 * - PREPARING, ARRANGING: bắt đầu rồi hoàn thành. Làm lại ARRANGING sau khi QC từ chối bắt đầu từ `REWORK_REQUIRED`.
 * - Hoàn thành ARRANGING: bước QC chuyển sang `IN_PROGRESS` (chờ kiểm tra).
 * - QC duyệt: QC hoàn thành. QC từ chối: QC về `PENDING`, ARRANGING sang `REWORK_REQUIRED`.
 * - READY và HANDOVER: hoàn thành thẳng, theo đúng thứ tự (READY sau QC, HANDOVER sau READY).
 */
export function planTransition(
    journeyStatus: JourneyStatus,
    steps: readonly StepState[],
    action: StepAction,
): TransitionPlan {
    if (journeyStatus === 'CANCELLED') return { ok: false, reason: 'JOURNEY_CANCELLED' };

    const finish = (updates: StepState[]): TransitionPlan => {
        const next = steps.map((step) => updates.find((update) => update.code === step.code) ?? step);
        return { ok: true, updates, journeyStatus: deriveJourneyStatus(next) };
    };

    if (action.type === 'QC') {
        if (statusOf(steps, 'QC') !== 'IN_PROGRESS') return { ok: false, reason: 'QC_NOT_PENDING' };
        return action.result === 'APPROVED'
            ? finish([{ code: 'QC', status: 'COMPLETED' }])
            : finish([
                  { code: 'QC', status: 'PENDING' },
                  { code: 'ARRANGING', status: 'REWORK_REQUIRED' },
              ]);
    }

    const { step } = action;
    const current = statusOf(steps, step);

    if (action.type === 'START') {
        if (step !== 'PREPARING' && step !== 'ARRANGING') return { ok: false, reason: 'STEP_NOT_STARTABLE' };
        if (current !== 'PENDING' && current !== 'REWORK_REQUIRED') return { ok: false, reason: 'STEP_NOT_STARTABLE' };
        if (step === 'ARRANGING' && statusOf(steps, 'PREPARING') !== 'COMPLETED') {
            return { ok: false, reason: 'PREVIOUS_STEP_INCOMPLETE' };
        }
        return finish([{ code: step, status: 'IN_PROGRESS' }]);
    }

    // COMPLETE
    if (step === 'QC') return { ok: false, reason: 'STEP_NOT_COMPLETABLE' };
    if (step === 'PREPARING' || step === 'ARRANGING') {
        if (current !== 'IN_PROGRESS') return { ok: false, reason: 'STEP_NOT_COMPLETABLE' };
        return finish(
            step === 'ARRANGING'
                ? [
                      { code: 'ARRANGING', status: 'COMPLETED' },
                      { code: 'QC', status: 'IN_PROGRESS' },
                  ]
                : [{ code: 'PREPARING', status: 'COMPLETED' }],
        );
    }

    const previous: StepCode = step === 'READY' ? 'QC' : 'READY';
    if (current === 'COMPLETED') return { ok: false, reason: 'STEP_NOT_COMPLETABLE' };
    if (statusOf(steps, previous) !== 'COMPLETED') return { ok: false, reason: 'PREVIOUS_STEP_INCOMPLETE' };
    return finish([{ code: step, status: 'COMPLETED' }]);
}

/** Người được làm bước này: admin làm mọi bước; florist chỉ làm bước của florist và phải đang được phân công. */
export function canActOnStep(input: { isAdmin: boolean; isAssignedFlorist: boolean }, step: StepCode): boolean {
    if (input.isAdmin) return true;
    return FLORIST_STEPS.has(step) && input.isAssignedFlorist;
}

/** Hành trình đã `READY` hoặc xong thì không cản việc giao đơn. */
export const isShippable = (status: string): boolean => status === 'READY' || status === 'COMPLETED';

export const MAX_PHOTO_CAPTION_LENGTH = 300;
