import { describe, expect, it } from 'vitest'

import type { StepCode, StepStatus } from '@/features/fulfillment/types/journey'
import {
  STEP_ORDER,
  actionLabel,
  availableActions,
  completedCount,
  customerStepLabels,
  stepLabels,
} from '@/features/fulfillment/utils/journeyHelpers'
import { ALLOWED_PHOTO_TYPES, MAX_PHOTO_BYTES, validatePhotoFile } from '@/features/fulfillment/utils/photo'

type JourneyStatus = Parameters<typeof availableActions>[0]['status']

function journey(status: JourneyStatus, overrides: Partial<Record<StepCode, StepStatus>> = {}) {
  return { status, steps: STEP_ORDER.map((code) => ({ code, status: overrides[code] ?? 'PENDING' })) } as Parameters<
    typeof availableActions
  >[0]
}

describe('availableActions', () => {
  it('hành trình mới: chỉ bắt đầu chuẩn bị', () => {
    expect(availableActions(journey('NOT_STARTED'), 'florist')).toEqual([{ kind: 'start', step: 'PREPARING' }])
  })

  it('đang chuẩn bị thì chỉ hoàn thành chuẩn bị; chưa được bắt đầu cắm hoa', () => {
    expect(availableActions(journey('IN_PROGRESS', { PREPARING: 'IN_PROGRESS' }), 'florist')).toEqual([
      { kind: 'complete', step: 'PREPARING' },
    ])
  })

  it('chuẩn bị xong thì được bắt đầu cắm hoa', () => {
    expect(availableActions(journey('IN_PROGRESS', { PREPARING: 'COMPLETED' }), 'florist')).toEqual([
      { kind: 'start', step: 'ARRANGING' },
    ])
  })

  it('cần làm lại sau khi QC từ chối thì bắt đầu cắm hoa lại', () => {
    const rework = journey('IN_PROGRESS', { PREPARING: 'COMPLETED', ARRANGING: 'REWORK_REQUIRED' })
    expect(availableActions(rework, 'florist')).toEqual([{ kind: 'start', step: 'ARRANGING' }])
  })

  it('chờ QC: florist không có việc, admin được kiểm tra', () => {
    const qc = journey('QC_PENDING', { PREPARING: 'COMPLETED', ARRANGING: 'COMPLETED', QC: 'IN_PROGRESS' })
    expect(availableActions(qc, 'florist')).toEqual([])
    expect(availableActions(qc, 'admin')).toEqual([{ kind: 'qc' }])
  })

  it('QC xong: được đánh dấu sẵn sàng; sẵn sàng rồi chỉ admin bàn giao', () => {
    const approved = journey('IN_PROGRESS', { PREPARING: 'COMPLETED', ARRANGING: 'COMPLETED', QC: 'COMPLETED' })
    expect(availableActions(approved, 'florist')).toEqual([{ kind: 'complete', step: 'READY' }])

    const ready = journey('READY', { PREPARING: 'COMPLETED', ARRANGING: 'COMPLETED', QC: 'COMPLETED', READY: 'COMPLETED' })
    expect(availableActions(ready, 'florist')).toEqual([])
    expect(availableActions(ready, 'admin')).toEqual([{ kind: 'complete', step: 'HANDOVER' }])
  })

  it('hành trình đã huỷ không có thao tác nào', () => {
    expect(availableActions(journey('CANCELLED'), 'admin')).toEqual([])
  })
})

describe('nhãn và tiện ích', () => {
  it('có nhãn cho mọi bước và nhãn riêng cho khách', () => {
    for (const code of STEP_ORDER) {
      expect(stepLabels[code]).toBeTruthy()
      expect(customerStepLabels[code]).toBeTruthy()
    }
    expect(actionLabel({ kind: 'qc' })).toBe('Kiểm tra chất lượng')
    expect(actionLabel({ kind: 'start', step: 'ARRANGING' })).toBe('Bắt đầu cắm hoa')
    expect(actionLabel({ kind: 'complete', step: 'READY' })).toBe('Đánh dấu sẵn sàng')
  })

  it('đếm số bước đã hoàn thành', () => {
    expect(completedCount(journey('IN_PROGRESS', { PREPARING: 'COMPLETED', ARRANGING: 'IN_PROGRESS' }).steps)).toBe(1)
  })
})

describe('validatePhotoFile', () => {
  it('chấp nhận JPG, PNG, WebP trong giới hạn dung lượng', () => {
    for (const type of ALLOWED_PHOTO_TYPES) expect(validatePhotoFile({ size: 1000, type })).toBeNull()
  })

  it('từ chối định dạng lạ và ảnh quá lớn', () => {
    expect(validatePhotoFile({ size: 1000, type: 'image/gif' })).toContain('JPG')
    expect(validatePhotoFile({ size: MAX_PHOTO_BYTES + 1, type: 'image/png' })).toContain('5MB')
    expect(validatePhotoFile({ size: MAX_PHOTO_BYTES, type: 'image/png' })).toBeNull()
  })
})
