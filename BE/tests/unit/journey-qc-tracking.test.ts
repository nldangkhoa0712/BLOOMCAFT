import { describe, expect, it } from 'vitest';
import {
    MAX_PHOTOS_PER_STEP,
    PHOTO_REQUIRED_STEP,
    canDeletePhoto,
    describeJourneyEvent,
    toCustomerStepStatus,
} from '../../src/modules/fulfillment/fulfillment.rules';

describe('describeJourneyEvent', () => {
    it('ghi QC đạt và QC từ chối kèm lý do vào lịch sử đơn', () => {
        expect(describeJourneyEvent({ type: 'QC', result: 'APPROVED' }, 2, null)).toBe('Bó 2: kiểm tra chất lượng đạt');
        expect(describeJourneyEvent({ type: 'QC', result: 'REJECTED' }, 1, 'Hoa lệch màu')).toBe(
            'Bó 1: kiểm tra chất lượng không đạt, cần làm lại. Lý do: Hoa lệch màu',
        );
    });

    it('ghi bó sẵn sàng giao và bàn giao', () => {
        expect(describeJourneyEvent({ type: 'COMPLETE', step: 'READY' }, 1, null)).toBe('Bó 1 đã sẵn sàng giao');
        expect(describeJourneyEvent({ type: 'COMPLETE', step: 'HANDOVER' }, 3, null)).toBe('Bó 3 đã bàn giao');
    });

    it('các hành động còn lại không ghi vào lịch sử đơn', () => {
        expect(describeJourneyEvent({ type: 'START', step: 'PREPARING' }, 1, null)).toBeNull();
        expect(describeJourneyEvent({ type: 'COMPLETE', step: 'PREPARING' }, 1, null)).toBeNull();
        expect(describeJourneyEvent({ type: 'COMPLETE', step: 'ARRANGING' }, 1, null)).toBeNull();
    });
});

describe('canDeletePhoto', () => {
    it('florist xoá được ảnh khi QC chưa duyệt, sau khi duyệt chỉ admin được xoá', () => {
        expect(canDeletePhoto({ isAdmin: false, qcApproved: false })).toBe(true);
        expect(canDeletePhoto({ isAdmin: false, qcApproved: true })).toBe(false);
        expect(canDeletePhoto({ isAdmin: true, qcApproved: true })).toBe(true);
    });
});

describe('toCustomerStepStatus', () => {
    it('khách không thấy trạng thái "cần làm lại"', () => {
        expect(toCustomerStepStatus('REWORK_REQUIRED')).toBe('IN_PROGRESS');
    });

    it('giữ nguyên các trạng thái còn lại', () => {
        expect(toCustomerStepStatus('PENDING')).toBe('PENDING');
        expect(toCustomerStepStatus('IN_PROGRESS')).toBe('IN_PROGRESS');
        expect(toCustomerStepStatus('COMPLETED')).toBe('COMPLETED');
    });
});

describe('quy tắc ảnh', () => {
    it('ảnh thành phẩm bắt buộc ở bước cắm hoa và mỗi bước tối đa 10 ảnh', () => {
        expect(PHOTO_REQUIRED_STEP).toBe('ARRANGING');
        expect(MAX_PHOTOS_PER_STEP).toBe(10);
    });
});
