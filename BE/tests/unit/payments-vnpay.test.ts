import { describe, expect, it } from 'vitest';
import {
    buildPaymentUrl,
    buildSignData,
    formatVnpayDate,
    normalizeClientIp,
    parseVnpayDate,
    signParams,
    verifyParams,
    verifyQueryResponse,
    hmacSha512,
} from '../../src/modules/payments/payments.vnpay';
import {
    canPayOnline,
    isPastExpiryGrace,
    isPaymentBlockingConfirmation,
    isPaymentOverdue,
    needsRefund,
    outcomeOfVnpay,
    orderInfoOf,
    paymentDeadline,
    toGatewayAmount,
    txnRefOf,
} from '../../src/modules/payments/payments.rules';

const SECRET = 'test-secret-not-real';
const config = {
    tmnCode: 'TESTCODE',
    hashSecret: SECRET,
    paymentUrl: 'https://sandbox.example.test/paymentv2/vpcpay.html',
    apiUrl: 'https://sandbox.example.test/merchant_webapi/api/transaction',
    returnUrl: 'http://localhost:5173/payment/vnpay-return',
};

describe('VNPay: chuỗi ký và chữ ký', () => {
    it('sắp tham số theo tên, mã hoá kiểu PHP và bỏ tham số chữ ký', () => {
        const data = buildSignData({
            vnp_OrderInfo: 'Thanh toan don 1',
            vnp_Amount: '100',
            vnp_SecureHash: 'abc',
            vnp_SecureHashType: 'HmacSHA512',
        });
        expect(data).toBe('vnp_Amount=100&vnp_OrderInfo=Thanh+toan+don+1');
    });

    it('ký rồi xác thực được, sửa dữ liệu thì không xác thực', () => {
        const params = { vnp_Amount: '100', vnp_TxnRef: 'BC-1-1' };
        const signed = { ...params, vnp_SecureHash: signParams(params, SECRET) };
        expect(verifyParams(signed, SECRET)).toBe(true);
        expect(verifyParams({ ...signed, vnp_Amount: '200' }, SECRET)).toBe(false);
        expect(verifyParams(params, SECRET)).toBe(false);
        expect(verifyParams(signed, 'other-secret')).toBe(false);
    });
});

describe('VNPay: ngày giờ và IP', () => {
    it('định dạng ngày theo giờ Việt Nam và đọc lại đúng', () => {
        const date = new Date('2026-01-02T03:04:05.000Z');
        expect(formatVnpayDate(date)).toBe('20260102100405');
        expect(parseVnpayDate('20260102100405')?.toISOString()).toBe(date.toISOString());
        expect(parseVnpayDate('abc')).toBeNull();
        expect(parseVnpayDate(undefined)).toBeNull();
    });

    it('chuẩn hoá IP localhost và IPv4-mapped', () => {
        expect(normalizeClientIp('::1')).toBe('127.0.0.1');
        expect(normalizeClientIp(undefined)).toBe('127.0.0.1');
        expect(normalizeClientIp('::ffff:203.0.113.5')).toBe('203.0.113.5');
        expect(normalizeClientIp('203.0.113.5')).toBe('203.0.113.5');
    });
});

describe('VNPay: đường dẫn thanh toán', () => {
    it('chứa số tiền nhân 100, mã giao dịch và chữ ký hợp lệ', () => {
        const url = new URL(
            buildPaymentUrl(config, {
                txnRef: 'BC20260101-1',
                amount: 25_000_000,
                orderInfo: 'Thanh toan don hang BC20260101',
                ipAddress: '::1',
                createdAt: new Date('2026-01-01T00:00:00Z'),
                expiresAt: new Date('2026-01-01T00:15:00Z'),
            }),
        );
        const params = Object.fromEntries(url.searchParams.entries());
        expect(url.origin + url.pathname).toBe(config.paymentUrl);
        expect(params['vnp_Amount']).toBe('25000000');
        expect(params['vnp_TxnRef']).toBe('BC20260101-1');
        expect(params['vnp_TmnCode']).toBe('TESTCODE');
        expect(params['vnp_IpAddr']).toBe('127.0.0.1');
        expect(params['vnp_CreateDate']).toBe('20260101070000');
        expect(params['vnp_ExpireDate']).toBe('20260101071500');
        expect(verifyParams(params, SECRET)).toBe(true);
    });
});

describe('VNPay: phản hồi querydr', () => {
    it('chỉ chấp nhận phản hồi có chữ ký đúng', () => {
        const data: Record<string, string> = {
            vnp_ResponseId: 'r1',
            vnp_Command: 'querydr',
            vnp_ResponseCode: '00',
            vnp_Message: 'QueryDR Success',
            vnp_TmnCode: 'TESTCODE',
            vnp_TxnRef: 'BC-1',
            vnp_Amount: '100',
            vnp_TransactionStatus: '00',
        };
        const fields = [
            'vnp_ResponseId', 'vnp_Command', 'vnp_ResponseCode', 'vnp_Message', 'vnp_TmnCode', 'vnp_TxnRef',
            'vnp_Amount', 'vnp_BankCode', 'vnp_PayDate', 'vnp_TransactionNo', 'vnp_TransactionType',
            'vnp_TransactionStatus', 'vnp_OrderInfo', 'vnp_PromotionCode', 'vnp_PromotionAmount',
        ];
        const signature = hmacSha512(SECRET, fields.map((f) => data[f] ?? '').join('|'));
        expect(verifyQueryResponse({ ...data, vnp_SecureHash: signature }, SECRET)).toBe(true);
        expect(verifyQueryResponse({ ...data, vnp_Amount: '999', vnp_SecureHash: signature }, SECRET)).toBe(false);
        expect(verifyQueryResponse(data, SECRET)).toBe(false);
    });
});

describe('Quy tắc thanh toán', () => {
    it('hạn thanh toán là 15 phút sau khi tạo đơn', () => {
        const created = Date.parse('2026-01-01T00:00:00Z');
        expect(paymentDeadline(created).toISOString()).toBe('2026-01-01T00:15:00.000Z');
    });

    it('mã giao dịch, nội dung và số tiền đúng định dạng', () => {
        expect(txnRefOf('BC-2026-0001', 2)).toBe('BC-2026-0001-2');
        expect(orderInfoOf('BC-2026-0001')).toBe('Thanh toan don hang BC20260001');
        expect(toGatewayAmount('250000.00')).toBe(25_000_000);
    });

    describe('hạn thanh toán, hoàn tiền và chặn xác nhận', () => {
        const created = Date.parse('2026-01-01T00:00:00Z');
        const order = { paymentMethod: 'VNPAY', status: 'PENDING', paymentStatus: 'UNPAID', createdAtMs: created };
        const at = (minutes: number) => created + minutes * 60_000;

        it('chỉ đơn VNPay chờ thanh toán mới quá hạn, đúng mốc 15 phút', () => {
            expect(isPaymentOverdue(order, at(14))).toBe(false);
            expect(isPaymentOverdue(order, at(15))).toBe(true);
            expect(isPaymentOverdue({ ...order, paymentMethod: 'COD' }, at(60))).toBe(false);
            expect(isPaymentOverdue({ ...order, status: 'CANCELLED' }, at(60))).toBe(false);
            expect(isPaymentOverdue({ ...order, paymentStatus: 'PAID' }, at(60))).toBe(false);
        });

        it('chỉ trả tiền (lại) được trước hạn', () => {
            expect(canPayOnline(order, at(14))).toBe(true);
            expect(canPayOnline(order, at(15))).toBe(false);
            expect(canPayOnline({ ...order, paymentMethod: 'COD' }, at(1))).toBe(false);
        });

        it('thời gian ân hạn 45 phút sau hạn', () => {
            expect(isPastExpiryGrace(order, at(59))).toBe(false);
            expect(isPastExpiryGrace(order, at(60))).toBe(true);
        });

        it('cần hoàn tiền khi đơn huỷ mà đã trả', () => {
            expect(needsRefund({ status: 'CANCELLED', paymentStatus: 'PAID' })).toBe(true);
            expect(needsRefund({ status: 'CANCELLED', paymentStatus: 'REFUNDED' })).toBe(false);
            expect(needsRefund({ status: 'PENDING', paymentStatus: 'PAID' })).toBe(false);
        });

        it('chặn xác nhận đơn VNPay chưa trả, không chặn COD hay bước khác', () => {
            expect(isPaymentBlockingConfirmation('CONFIRMED', { paymentMethod: 'VNPAY', paymentStatus: 'UNPAID' })).toBe(true);
            expect(isPaymentBlockingConfirmation('CONFIRMED', { paymentMethod: 'VNPAY', paymentStatus: 'PAID' })).toBe(false);
            expect(isPaymentBlockingConfirmation('CONFIRMED', { paymentMethod: 'COD', paymentStatus: 'UNPAID' })).toBe(false);
            expect(isPaymentBlockingConfirmation('CANCELLED', { paymentMethod: 'VNPAY', paymentStatus: 'UNPAID' })).toBe(false);
        });
    });

    it('chỉ thành công khi cả hai mã đều là 00', () => {
        expect(outcomeOfVnpay('00', '00')).toBe('SUCCESS');
        expect(outcomeOfVnpay('00', '02')).toBe('FAILED');
        expect(outcomeOfVnpay('24', '02')).toBe('FAILED');
        expect(outcomeOfVnpay(undefined, undefined)).toBe('FAILED');
    });
});
