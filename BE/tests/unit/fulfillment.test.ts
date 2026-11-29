import { describe, expect, it } from 'vitest';
import {
    STEP_CODES,
    canActOnStep,
    deriveJourneyStatus,
    isShippable,
    planTransition,
    type JourneyStatus,
    type StepAction,
    type StepCode,
    type StepState,
    type StepStatus,
} from '../../src/modules/fulfillment/fulfillment.rules';
import { journeyListQuerySchema, photoBodySchema, qcSchema, stepParamsSchema } from '../../src/modules/fulfillment/fulfillment.schema';
import { currentStepOf } from '../../src/modules/fulfillment/fulfillment.service';

const journeyId = '9e1c6d1e-7b7f-4a3c-9f55-2b5cf3a1f999';

function steps(overrides: Partial<Record<StepCode, StepStatus>> = {}): StepState[] {
    return STEP_CODES.map((code) => ({ code, status: overrides[code] ?? 'PENDING' }));
}

/** Áp một hành động lên các bước như repository sẽ làm, để chạy chuỗi thao tác. */
function apply(state: { status: JourneyStatus; steps: StepState[] }, action: StepAction) {
    const plan = planTransition(state.status, state.steps, action);
    if (!plan.ok) return { state, plan };
    return {
        state: {
            status: plan.journeyStatus,
            steps: state.steps.map((step) => plan.updates.find((update) => update.code === step.code) ?? step),
        },
        plan,
    };
}

describe('deriveJourneyStatus', () => {
    it('suy ra trạng thái từ các bước', () => {
        expect(deriveJourneyStatus(steps())).toBe('NOT_STARTED');
        expect(deriveJourneyStatus(steps({ PREPARING: 'IN_PROGRESS' }))).toBe('IN_PROGRESS');
        expect(deriveJourneyStatus(steps({ PREPARING: 'COMPLETED', ARRANGING: 'COMPLETED', QC: 'IN_PROGRESS' }))).toBe('QC_PENDING');
        expect(deriveJourneyStatus(steps({ PREPARING: 'COMPLETED', ARRANGING: 'COMPLETED', QC: 'COMPLETED', READY: 'COMPLETED' }))).toBe('READY');
        expect(
            deriveJourneyStatus(steps({ PREPARING: 'COMPLETED', ARRANGING: 'COMPLETED', QC: 'COMPLETED', READY: 'COMPLETED', HANDOVER: 'COMPLETED' })),
        ).toBe('COMPLETED');
    });
});

describe('planTransition: luồng đầy đủ', () => {
    it('chạy từ chuẩn bị tới bàn giao theo đúng thứ tự', () => {
        let state = { status: 'NOT_STARTED' as JourneyStatus, steps: steps() };
        const run = (action: StepAction) => {
            const result = apply(state, action);
            expect(result.plan.ok).toBe(true);
            state = result.state;
        };

        run({ type: 'START', step: 'PREPARING' });
        run({ type: 'COMPLETE', step: 'PREPARING' });
        run({ type: 'START', step: 'ARRANGING' });
        run({ type: 'COMPLETE', step: 'ARRANGING' });
        expect(state.status).toBe('QC_PENDING');
        run({ type: 'QC', result: 'APPROVED' });
        run({ type: 'COMPLETE', step: 'READY' });
        expect(state.status).toBe('READY');
        run({ type: 'COMPLETE', step: 'HANDOVER' });
        expect(state.status).toBe('COMPLETED');
    });

    it('QC từ chối đưa ARRANGING về làm lại rồi QC lại được', () => {
        let state = { status: 'QC_PENDING' as JourneyStatus, steps: steps({ PREPARING: 'COMPLETED', ARRANGING: 'COMPLETED', QC: 'IN_PROGRESS' }) };

        state = apply(state, { type: 'QC', result: 'REJECTED' }).state;
        expect(state.steps.find((s) => s.code === 'ARRANGING')!.status).toBe('REWORK_REQUIRED');
        expect(state.steps.find((s) => s.code === 'QC')!.status).toBe('PENDING');
        expect(state.status).toBe('IN_PROGRESS');

        state = apply(state, { type: 'START', step: 'ARRANGING' }).state;
        state = apply(state, { type: 'COMPLETE', step: 'ARRANGING' }).state;
        expect(state.status).toBe('QC_PENDING');
        state = apply(state, { type: 'QC', result: 'APPROVED' }).state;
        expect(state.steps.find((s) => s.code === 'QC')!.status).toBe('COMPLETED');
    });
});

describe('planTransition: từ chối thao tác sai', () => {
    const base = { status: 'NOT_STARTED' as JourneyStatus, steps: steps() };

    it.each([
        ['không thể bắt đầu cắm hoa khi chưa chuẩn bị xong', { type: 'START', step: 'ARRANGING' }, 'PREVIOUS_STEP_INCOMPLETE'],
        ['không thể hoàn thành khi chưa bắt đầu', { type: 'COMPLETE', step: 'PREPARING' }, 'STEP_NOT_COMPLETABLE'],
        ['QC không bắt đầu thủ công', { type: 'START', step: 'QC' }, 'STEP_NOT_STARTABLE'],
        ['READY không có bước bắt đầu', { type: 'START', step: 'READY' }, 'STEP_NOT_STARTABLE'],
        ['QC không hoàn thành thủ công', { type: 'COMPLETE', step: 'QC' }, 'STEP_NOT_COMPLETABLE'],
        ['không QC khi chưa chờ kiểm tra', { type: 'QC', result: 'APPROVED' }, 'QC_NOT_PENDING'],
        ['không sẵn sàng khi chưa qua QC', { type: 'COMPLETE', step: 'READY' }, 'PREVIOUS_STEP_INCOMPLETE'],
        ['không bàn giao khi chưa sẵn sàng', { type: 'COMPLETE', step: 'HANDOVER' }, 'PREVIOUS_STEP_INCOMPLETE'],
    ] as Array<[string, StepAction, string]>)('%s', (_name, action, reason) => {
        expect(planTransition(base.status, base.steps, action)).toEqual({ ok: false, reason });
    });

    it('hành trình đã huỷ không nhận thao tác nào', () => {
        expect(planTransition('CANCELLED', base.steps, { type: 'START', step: 'PREPARING' })).toEqual({
            ok: false,
            reason: 'JOURNEY_CANCELLED',
        });
    });

    it('không bắt đầu lại bước đã hoàn thành hoặc đang làm', () => {
        const doing = steps({ PREPARING: 'IN_PROGRESS' });
        expect(planTransition('IN_PROGRESS', doing, { type: 'START', step: 'PREPARING' })).toMatchObject({ ok: false });
        const done = steps({ PREPARING: 'COMPLETED' });
        expect(planTransition('IN_PROGRESS', done, { type: 'START', step: 'PREPARING' })).toMatchObject({ ok: false });
    });

    it('không hoàn thành READY hai lần', () => {
        const ready = steps({ PREPARING: 'COMPLETED', ARRANGING: 'COMPLETED', QC: 'COMPLETED', READY: 'COMPLETED' });
        expect(planTransition('READY', ready, { type: 'COMPLETE', step: 'READY' })).toEqual({ ok: false, reason: 'STEP_NOT_COMPLETABLE' });
    });
});

describe('phân quyền theo bước', () => {
    it('admin làm mọi bước', () => {
        for (const step of STEP_CODES) expect(canActOnStep({ isAdmin: true, isAssignedFlorist: false }, step)).toBe(true);
    });

    it('florist được phân công chỉ làm chuẩn bị, cắm hoa, sẵn sàng', () => {
        const florist = { isAdmin: false, isAssignedFlorist: true };
        expect(canActOnStep(florist, 'PREPARING')).toBe(true);
        expect(canActOnStep(florist, 'ARRANGING')).toBe(true);
        expect(canActOnStep(florist, 'READY')).toBe(true);
        expect(canActOnStep(florist, 'QC')).toBe(false);
        expect(canActOnStep(florist, 'HANDOVER')).toBe(false);
    });

    it('florist không được phân công không làm được gì', () => {
        for (const step of STEP_CODES) expect(canActOnStep({ isAdmin: false, isAssignedFlorist: false }, step)).toBe(false);
    });
});

describe('tiện ích', () => {
    it('chỉ READY và COMPLETED mới giao được', () => {
        expect(isShippable('READY')).toBe(true);
        expect(isShippable('COMPLETED')).toBe(true);
        expect(isShippable('IN_PROGRESS')).toBe(false);
        expect(isShippable('CANCELLED')).toBe(false);
    });

    it('bước hiện tại là bước đầu tiên chưa hoàn thành', () => {
        expect(currentStepOf(steps())).toBe('PREPARING');
        expect(currentStepOf(steps({ PREPARING: 'COMPLETED', ARRANGING: 'COMPLETED' }))).toBe('QC');
        expect(currentStepOf(STEP_CODES.map((code) => ({ code, status: 'COMPLETED' as const })))).toBeNull();
    });
});

describe('validate đầu vào', () => {
    it('QC từ chối bắt buộc có ghi chú, duyệt thì không bắt buộc', () => {
        expect(qcSchema.safeParse({ result: 'REJECTED' }).success).toBe(false);
        expect(qcSchema.safeParse({ result: 'REJECTED', remarks: '   ' }).success).toBe(false);
        expect(qcSchema.safeParse({ result: 'REJECTED', remarks: 'Hoa lệch màu' }).success).toBe(true);
        expect(qcSchema.safeParse({ result: 'APPROVED' }).success).toBe(true);
        expect(qcSchema.safeParse({ result: 'MAYBE' }).success).toBe(false);
    });

    it('mã bước và id hành trình phải hợp lệ', () => {
        expect(stepParamsSchema.safeParse({ journeyId, stepCode: 'ARRANGING' }).success).toBe(true);
        expect(stepParamsSchema.safeParse({ journeyId, stepCode: 'LA' }).success).toBe(false);
        expect(stepParamsSchema.safeParse({ journeyId: 'x', stepCode: 'QC' }).success).toBe(false);
    });

    it('ảnh mặc định không công khai và chuyển isPublic từ chuỗi form-data', () => {
        expect(photoBodySchema.parse({}).isPublic).toBe(false);
        expect(photoBodySchema.parse({ isPublic: 'true', caption: 'Đang cắm' })).toEqual({ isPublic: true, caption: 'Đang cắm' });
        expect(photoBodySchema.safeParse({ isPublic: 'yes' }).success).toBe(false);
    });

    it('lọc danh sách chuyển assigned từ chuỗi và chặn trường lạ', () => {
        expect(journeyListQuerySchema.parse({ assigned: 'false' }).assigned).toBe(false);
        expect(journeyListQuerySchema.parse({ status: 'QC_PENDING' }).status).toBe('QC_PENDING');
        expect(journeyListQuerySchema.safeParse({ status: 'LA' }).success).toBe(false);
        expect(journeyListQuerySchema.safeParse({ xyz: 1 }).success).toBe(false);
    });
});
