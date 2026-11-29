export const STEP_CODES = ['PREPARING', 'ARRANGING', 'QC', 'READY', 'HANDOVER'] as const;
export type StepCode = (typeof STEP_CODES)[number];

export const STEP_STATUSES = ['PENDING', 'IN_PROGRESS', 'COMPLETED', 'REWORK_REQUIRED'] as const;
export type StepStatus = (typeof STEP_STATUSES)[number];

export const JOURNEY_STATUSES = ['NOT_STARTED', 'IN_PROGRESS', 'QC_PENDING', 'READY', 'COMPLETED', 'CANCELLED'] as const;
export type JourneyStatus = (typeof JOURNEY_STATUSES)[number];

export type QcResult = 'APPROVED' | 'REJECTED';

/** Bước do florist làm; QC và bàn giao chỉ admin làm. */
export const FLORIST_STEPS: ReadonlySet<StepCode> = new Set<StepCode>(['PREPARING', 'ARRANGING', 'READY']);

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
