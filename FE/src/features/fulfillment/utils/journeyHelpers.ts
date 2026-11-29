import type { JourneyDetail, JourneyStatus, StepAction, StepCode, StepStatus } from '@/features/fulfillment/types/journey'

export const STEP_ORDER: StepCode[] = ['PREPARING', 'ARRANGING', 'QC', 'READY', 'HANDOVER']

export const stepLabels: Record<StepCode, string> = {
  ARRANGING: 'Cắm hoa',
  HANDOVER: 'Bàn giao',
  PREPARING: 'Chuẩn bị',
  QC: 'Kiểm tra chất lượng',
  READY: 'Sẵn sàng',
}

/** Tên bước hiển thị cho khách (bỏ thuật ngữ nội bộ như QC). */
export const customerStepLabels: Record<StepCode, string> = {
  ARRANGING: 'Florist cắm hoa',
  HANDOVER: 'Bàn giao cho đơn vị giao hàng',
  PREPARING: 'Chuẩn bị nguyên liệu',
  QC: 'Kiểm tra chất lượng',
  READY: 'Bó hoa sẵn sàng giao',
}

export const stepStatusLabels: Record<StepStatus, string> = {
  COMPLETED: 'Hoàn thành',
  IN_PROGRESS: 'Đang làm',
  PENDING: 'Chưa tới',
  REWORK_REQUIRED: 'Cần làm lại',
}

export const journeyStatusLabels: Record<JourneyStatus, string> = {
  CANCELLED: 'Đã huỷ',
  COMPLETED: 'Đã bàn giao',
  IN_PROGRESS: 'Đang thực hiện',
  NOT_STARTED: 'Chưa bắt đầu',
  QC_PENDING: 'Chờ kiểm tra',
  READY: 'Sẵn sàng giao',
}

/** Bước mà florist được làm; QC và bàn giao chỉ admin (khớp quy tắc của BE, BE vẫn kiểm tra lại). */
const FLORIST_STEPS: ReadonlySet<StepCode> = new Set<StepCode>(['PREPARING', 'ARRANGING', 'READY'])

type Role = 'admin' | 'florist'

/**
 * Các hành động đang khả dụng cho người dùng trên hành trình này. Chỉ để hiện nút đúng lúc;
 * BE là bên quyết định cuối cùng và trả lỗi nếu thao tác không hợp lệ.
 */
export function availableActions(journey: Pick<JourneyDetail, 'status' | 'steps'>, role: Role): StepAction[] {
  if (journey.status === 'CANCELLED') return []

  const status = (code: StepCode): StepStatus => journey.steps.find((step) => step.code === code)?.status ?? 'PENDING'
  const may = (code: StepCode) => role === 'admin' || FLORIST_STEPS.has(code)
  const actions: StepAction[] = []

  for (const step of ['PREPARING', 'ARRANGING'] as const) {
    const current = status(step)
    if (!may(step)) continue
    const ready = step === 'PREPARING' || status('PREPARING') === 'COMPLETED'
    if ((current === 'PENDING' || current === 'REWORK_REQUIRED') && ready) actions.push({ kind: 'start', step })
    if (current === 'IN_PROGRESS') actions.push({ kind: 'complete', step })
  }
  if (role === 'admin' && status('QC') === 'IN_PROGRESS') actions.push({ kind: 'qc' })
  if (status('QC') === 'COMPLETED' && status('READY') !== 'COMPLETED' && may('READY')) {
    actions.push({ kind: 'complete', step: 'READY' })
  }
  if (role === 'admin' && status('READY') === 'COMPLETED' && status('HANDOVER') !== 'COMPLETED') {
    actions.push({ kind: 'complete', step: 'HANDOVER' })
  }
  return actions
}

export function actionLabel(action: StepAction): string {
  if (action.kind === 'qc') return 'Kiểm tra chất lượng'
  if (action.step === 'READY') return 'Đánh dấu sẵn sàng'
  if (action.step === 'HANDOVER') return 'Xác nhận bàn giao'
  return action.kind === 'start' ? `Bắt đầu ${stepLabels[action.step].toLowerCase()}` : `Xong ${stepLabels[action.step].toLowerCase()}`
}

/** Bước cuối cùng đã hoàn thành, để hiện tiến độ dạng "3/5 bước". */
export function completedCount(steps: ReadonlyArray<{ status: StepStatus }>): number {
  return steps.filter((step) => step.status === 'COMPLETED').length
}

export const ACTIVE_JOURNEY_STATUSES: JourneyStatus[] = ['NOT_STARTED', 'IN_PROGRESS', 'QC_PENDING']

export const journeyStatusValues: JourneyStatus[] = [
  'NOT_STARTED',
  'IN_PROGRESS',
  'QC_PENDING',
  'READY',
  'COMPLETED',
  'CANCELLED',
]
