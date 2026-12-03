import { ApiError } from '../../utils/api-error';
import { toMinor } from '../orders/orders.rules';
import { getVnpayConfig, type VnpayConfig } from './payments.config';
import * as repository from './payments.repository';
import { isPastExpiryGrace, outcomeOfVnpay, toGatewayAmount } from './payments.rules';
import { logger } from '../../utils/logger';
import {
    buildPaymentUrl,
    normalizeClientIp,
    parseVnpayDate,
    queryTransaction,
    verifyParams,
    type GatewayQueryFn,
    type VnpayParams,
} from './payments.vnpay';

export interface PaymentLinkView {
    orderId: string;
    txnRef: string;
    paymentUrl: string;
    expiresAt: string;
}

export type ConfirmOutcome = 'PAID' | 'FAILED' | 'LATE_PAYMENT' | 'PENDING_CONFIRMATION';

export interface ConfirmView {
    orderId: string;
    orderNumber: string;
    outcome: ConfirmOutcome;
}

export function requireVnpayConfig(): VnpayConfig {
    const config = getVnpayConfig();
    if (!config) throw new ApiError(503, 'PAYMENT_NOT_CONFIGURED', 'Thanh toán VNPay hiện chưa được cấu hình');
    return config;
}

/** Tạo (hoặc tạo lại) đường dẫn thanh toán VNPay cho đơn của chính khách. */
export async function createPaymentLink(
    userId: string,
    orderId: string,
    ipAddress: string | undefined,
    at: Date = new Date(),
): Promise<PaymentLinkView> {
    const config = requireVnpayConfig();
    const result = await repository.startAttempt(userId, orderId, at);

    switch (result.status) {
        case 'ORDER_NOT_FOUND':
            throw new ApiError(404, 'ORDER_NOT_FOUND', 'Không tìm thấy đơn hàng');
        case 'NOT_PAYABLE':
            throw new ApiError(422, 'ORDER_NOT_PAYABLE', 'Đơn hàng này không còn cần thanh toán trực tuyến');
        case 'EXPIRED':
            throw new ApiError(422, 'PAYMENT_EXPIRED', 'Đơn hàng đã quá hạn thanh toán');
        case 'OK': {
            const { attempt } = result;
            const paymentUrl = buildPaymentUrl(config, {
                txnRef: attempt.txnRef,
                amount: toGatewayAmount(attempt.amount),
                orderInfo: attempt.orderInfo,
                ipAddress: normalizeClientIp(ipAddress),
                createdAt: attempt.createdAt,
                expiresAt: attempt.expiresAt,
            });
            return { orderId, txnRef: attempt.txnRef, paymentUrl, expiresAt: attempt.expiresAt.toISOString() };
        }
    }
}

function toViewOutcome(status: repository.ApplyResult['status']): ConfirmOutcome {
    switch (status) {
        case 'PAID':
        case 'ALREADY_PAID':
            return 'PAID';
        case 'LATE_PAYMENT':
            return 'LATE_PAYMENT';
        case 'FAILED_CANCELLED':
        case 'FAILED_IGNORED':
            return 'FAILED';
        default:
            return 'PENDING_CONFIRMATION';
    }
}

/**
 * Trang Return báo kết quả về BE. Chữ ký của dữ liệu trả về phải đúng; riêng kết quả thành công còn được
 * hỏi lại VNPay (`querydr`) trước khi ghi đã thanh toán. Hỏi không được thì giữ nguyên, báo "đang chờ xác nhận".
 */
export async function confirmReturn(
    userId: string,
    query: VnpayParams,
    gatewayQuery: GatewayQueryFn = queryTransaction,
): Promise<ConfirmView> {
    const config = requireVnpayConfig();
    if (query['vnp_TmnCode'] !== config.tmnCode || !verifyParams(query, config.hashSecret)) {
        throw new ApiError(400, 'INVALID_PAYMENT_SIGNATURE', 'Dữ liệu thanh toán không hợp lệ');
    }

    const txnRef = query['vnp_TxnRef'] ?? '';
    const txn = await repository.findTransactionByRef(txnRef);
    if (!txn || txn.userId !== userId) throw new ApiError(404, 'PAYMENT_NOT_FOUND', 'Không tìm thấy giao dịch thanh toán');

    const view = (outcome: ConfirmOutcome): ConfirmView => ({ orderId: txn.orderId, orderNumber: txn.orderNumber, outcome });

    const amountMinor = Number(query['vnp_Amount']);
    if (!Number.isFinite(amountMinor) || amountMinor !== toMinor(txn.amount)) {
        throw new ApiError(409, 'PAYMENT_AMOUNT_MISMATCH', 'Số tiền thanh toán không khớp với đơn hàng');
    }

    // Khách tải lại trang kết quả: đã ghi thành công thì khỏi hỏi lại VNPay (hỏi trùng trong 5 phút bị từ chối).
    if (txn.status === 'SUCCESS') return view('PAID');

    const claimed = outcomeOfVnpay(query['vnp_ResponseCode'], query['vnp_TransactionStatus']);
    const responseCode = query['vnp_ResponseCode'];
    let gatewayTxnNo = query['vnp_TransactionNo'];
    let bankCode = query['vnp_BankCode'];
    let paidAt = parseVnpayDate(query['vnp_PayDate']);
    let raw: unknown = query;

    if (claimed === 'SUCCESS') {
        const verified = await gatewayQuery(config, {
            txnRef,
            transactionDate: txn.createdAt,
            ipAddress: '127.0.0.1',
            orderInfo: txn.orderInfo,
        });
        if (!verified || verified.responseCode !== '00') return view('PENDING_CONFIRMATION');
        if (outcomeOfVnpay(verified.responseCode, verified.transactionStatus) !== 'SUCCESS') return view('PENDING_CONFIRMATION');
        if (verified.amount !== undefined && verified.amount !== amountMinor) return view('PENDING_CONFIRMATION');

        gatewayTxnNo = verified.transactionNo ?? gatewayTxnNo;
        bankCode = verified.bankCode ?? bankCode;
        paidAt = parseVnpayDate(verified.payDate) ?? paidAt;
        raw = { return: query, query: verified.raw };
    }

    const applied = await repository.applyGatewayResult({
        txnRef,
        outcome: claimed,
        amountMinor,
        gatewayTxnNo,
        responseCode,
        bankCode,
        paidAt,
        raw,
    });
    return view(toViewOutcome(applied.status));
}

export interface IpnResponse {
    RspCode: string;
    Message: string;
}

/** IPN do VNPay gọi thẳng vào server (khi có địa chỉ công khai). Dùng chung hàm áp kết quả với Return. */
export async function handleIpn(query: VnpayParams): Promise<IpnResponse> {
    const config = getVnpayConfig();
    if (!config || query['vnp_TmnCode'] !== config.tmnCode || !verifyParams(query, config.hashSecret)) {
        return { RspCode: '97', Message: 'Invalid signature' };
    }

    const txnRef = query['vnp_TxnRef'] ?? '';
    const txn = await repository.findTransactionByRef(txnRef);
    if (!txn) return { RspCode: '01', Message: 'Order not found' };

    const amountMinor = Number(query['vnp_Amount']);
    if (!Number.isFinite(amountMinor) || amountMinor !== toMinor(txn.amount)) {
        return { RspCode: '04', Message: 'Invalid amount' };
    }

    if (txn.status === 'SUCCESS') return { RspCode: '02', Message: 'Order already confirmed' };

    const outcome = outcomeOfVnpay(query['vnp_ResponseCode'], query['vnp_TransactionStatus']);
    const applied = await repository.applyGatewayResult({
        txnRef,
        outcome,
        amountMinor,
        gatewayTxnNo: query['vnp_TransactionNo'],
        responseCode: query['vnp_ResponseCode'],
        bankCode: query['vnp_BankCode'],
        paidAt: parseVnpayDate(query['vnp_PayDate']),
        raw: query,
    });
    if (applied.status === 'AMOUNT_MISMATCH') return { RspCode: '04', Message: 'Invalid amount' };
    if (applied.status === 'TXN_NOT_FOUND') return { RspCode: '01', Message: 'Order not found' };
    return { RspCode: '00', Message: 'Confirm Success' };
}

export type ExpireOutcome = 'EXPIRED' | 'PAID' | 'SKIPPED';

/** Hỏi VNPay một lượt thanh toán; chưa cấu hình thì coi như không hỏi được. */
const queryWithConfig =
    (gatewayQuery: GatewayQueryFn) =>
    async (candidate: repository.OverdueCandidate) => {
        const config = getVnpayConfig();
        if (!config || !candidate.pendingTxnRef) return null;
        return gatewayQuery(config, {
            txnRef: candidate.pendingTxnRef,
            transactionDate: candidate.createdAt,
            ipAddress: '127.0.0.1',
            orderInfo: candidate.pendingOrderInfo,
        });
    };

/**
 * Xử lý một đơn VNPay quá hạn: hỏi VNPay trước. Đã trả thì ghi PAID, chưa trả thì huỷ đơn và trả tồn.
 * Hỏi không được thì bỏ qua để lần sau thử lại, trừ khi đã quá hạn đủ lâu (thời gian ân hạn) thì vẫn huỷ.
 */
export async function expireCandidate(
    candidate: repository.OverdueCandidate,
    at: Date,
    gatewayQuery: GatewayQueryFn = queryTransaction,
): Promise<ExpireOutcome> {
    if (candidate.pendingTxnRef) {
        const verified = await queryWithConfig(gatewayQuery)(candidate);

        if (verified === null) {
            const state = { paymentMethod: 'VNPAY', status: 'PENDING', paymentStatus: 'UNPAID', createdAtMs: candidate.createdAt.getTime() };
            if (!isPastExpiryGrace(state, at.getTime())) return 'SKIPPED';
        } else if (outcomeOfVnpay(verified.responseCode, verified.transactionStatus) === 'SUCCESS') {
            const applied = await repository.applyGatewayResult({
                txnRef: candidate.pendingTxnRef,
                outcome: 'SUCCESS',
                amountMinor: verified.amount,
                gatewayTxnNo: verified.transactionNo,
                responseCode: verified.responseCode,
                bankCode: verified.bankCode,
                paidAt: parseVnpayDate(verified.payDate),
                raw: { query: verified.raw },
            });
            if (applied.status === 'PAID' || applied.status === 'ALREADY_PAID' || applied.status === 'LATE_PAYMENT') return 'PAID';
            return 'SKIPPED';
        }
    }

    return (await repository.expireOverdueOrder(candidate.orderId, at)) ? 'EXPIRED' : 'SKIPPED';
}

const SWEEP_BATCH = 50;

/** Quét các đơn VNPay quá hạn (chạy định kỳ ở server). Lỗi một đơn không chặn các đơn còn lại. */
export async function sweepOverduePayments(
    at: Date = new Date(),
    gatewayQuery: GatewayQueryFn = queryTransaction,
): Promise<{ expired: number; paid: number; skipped: number }> {
    const summary = { expired: 0, paid: 0, skipped: 0 };
    for (const candidate of await repository.findOverdueCandidates(at, SWEEP_BATCH)) {
        try {
            const outcome = await expireCandidate(candidate, at, gatewayQuery);
            if (outcome === 'EXPIRED') summary.expired += 1;
            else if (outcome === 'PAID') summary.paid += 1;
            else summary.skipped += 1;
        } catch (error) {
            summary.skipped += 1;
            logger.error('Không xử lý được đơn quá hạn thanh toán', error, { orderNumber: candidate.orderNumber });
        }
    }
    return summary;
}

/** Kiểm tra tức thì một đơn khi khách mở xem: quá hạn thì xử lý ngay thay vì chờ lượt quét. */
export async function expireIfOverdue(
    orderId: string,
    at: Date = new Date(),
    gatewayQuery: GatewayQueryFn = queryTransaction,
): Promise<ExpireOutcome | null> {
    const [candidate] = await repository.findOverdueCandidates(at, 1, orderId);
    return candidate ? expireCandidate(candidate, at, gatewayQuery) : null;
}

/** Admin xác nhận đã hoàn tiền thủ công cho đơn đã huỷ mà khách đã trả. */
export async function confirmRefund(adminId: string, orderId: string, reason: string | null): Promise<void> {
    const result = await repository.markRefunded(adminId, orderId, reason);
    if (result.status === 'ORDER_NOT_FOUND') throw new ApiError(404, 'ORDER_NOT_FOUND', 'Không tìm thấy đơn hàng');
    if (result.status === 'NOT_REFUNDABLE') {
        throw new ApiError(422, 'ORDER_NOT_REFUNDABLE', 'Chỉ hoàn tiền được cho đơn đã huỷ mà khách đã thanh toán');
    }
}