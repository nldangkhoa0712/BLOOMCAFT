import { and, asc, desc, eq, lte } from 'drizzle-orm';
import { db } from '../../configs/db';
import {
    orderStatusHistoriesInCommerce,
    ordersInCommerce,
    paymentTransactionsInCommerce,
} from '../../db/drizzle/schema';
import type { Tx } from '../addresses/addresses.repository';
import { releaseActiveReservations } from '../orders/orders.repository';
import { toMinor } from '../orders/orders.rules';
import {
    PAYMENT_WINDOW_MINUTES,
    VNPAY_PROVIDER,
    isPaymentOverdue,
    needsRefund,
    orderInfoOf,
    paymentDeadline,
    txnRefOf,
    type GatewayOutcome,
} from './payments.rules';

const now = (): string => new Date().toISOString();

export interface PaymentAttempt {
    transactionId: string;
    orderId: string;
    orderNumber: string;
    txnRef: string;
    attempt: number;
    /** Số tiền đơn, đơn vị đồng (`numeric(14,2)` dạng chuỗi). */
    amount: string;
    orderInfo: string;
    createdAt: Date;
    expiresAt: Date;
}

export type StartAttemptResult =
    | { status: 'OK'; attempt: PaymentAttempt }
    | { status: 'ORDER_NOT_FOUND' }
    | { status: 'NOT_PAYABLE' }
    | { status: 'EXPIRED' };

/**
 * Mở một lượt thanh toán VNPay cho đơn: khoá dòng đơn, chuyển lượt đang chờ trước đó sang `SUPERSEDED`
 * (khách bấm thanh toán lại) rồi ghi lượt mới. Hạn thanh toán cố định từ lúc tạo đơn.
 */
export async function startAttempt(userId: string, orderId: string, at: Date): Promise<StartAttemptResult> {
    return db.transaction(async (tx): Promise<StartAttemptResult> => {
        const [order] = await tx
            .select({
                id: ordersInCommerce.id,
                orderNumber: ordersInCommerce.orderNumber,
                totalAmount: ordersInCommerce.totalAmount,
                status: ordersInCommerce.status,
                paymentMethod: ordersInCommerce.paymentMethod,
                paymentStatus: ordersInCommerce.paymentStatus,
                createdAt: ordersInCommerce.createdAt,
            })
            .from(ordersInCommerce)
            .where(and(eq(ordersInCommerce.id, orderId), eq(ordersInCommerce.userId, userId)))
            .for('update')
            .limit(1);
        if (!order) return { status: 'ORDER_NOT_FOUND' };
        if (order.paymentMethod !== VNPAY_PROVIDER || order.status !== 'PENDING' || order.paymentStatus !== 'UNPAID') {
            return { status: 'NOT_PAYABLE' };
        }

        const createdAt = new Date(order.createdAt);
        const expiresAt = paymentDeadline(createdAt.getTime());
        if (at.getTime() >= expiresAt.getTime()) return { status: 'EXPIRED' };

        await tx
            .update(paymentTransactionsInCommerce)
            .set({ status: 'SUPERSEDED', updatedAt: now() })
            .where(
                and(
                    eq(paymentTransactionsInCommerce.orderId, orderId),
                    eq(paymentTransactionsInCommerce.status, 'PENDING'),
                ),
            );

        const [last] = await tx
            .select({ attempt: paymentTransactionsInCommerce.attempt })
            .from(paymentTransactionsInCommerce)
            .where(eq(paymentTransactionsInCommerce.orderId, orderId))
            .orderBy(desc(paymentTransactionsInCommerce.attempt))
            .limit(1);
        const attempt = (last?.attempt ?? 0) + 1;
        const txnRef = txnRefOf(order.orderNumber, attempt);

        const [created] = await tx
            .insert(paymentTransactionsInCommerce)
            .values({
                orderId,
                provider: VNPAY_PROVIDER,
                attempt,
                txnRef,
                amount: order.totalAmount,
                expiresAt: expiresAt.toISOString(),
            })
            .returning({ id: paymentTransactionsInCommerce.id });

        return {
            status: 'OK',
            attempt: {
                transactionId: created!.id,
                orderId,
                orderNumber: order.orderNumber,
                txnRef,
                attempt,
                amount: order.totalAmount,
                orderInfo: orderInfoOf(order.orderNumber),
                createdAt: at,
                expiresAt,
            },
        };
    });
}

export interface TransactionLookup {
    transactionId: string;
    orderId: string;
    userId: string;
    orderNumber: string;
    txnRef: string;
    amount: string;
    status: string;
    orderInfo: string;
    createdAt: Date;
}

/** Tra lượt thanh toán theo `vnp_TxnRef`. */
export async function findTransactionByRef(txnRef: string): Promise<TransactionLookup | null> {
    const [row] = await db
        .select({
            transactionId: paymentTransactionsInCommerce.id,
            orderId: paymentTransactionsInCommerce.orderId,
            userId: ordersInCommerce.userId,
            orderNumber: ordersInCommerce.orderNumber,
            txnRef: paymentTransactionsInCommerce.txnRef,
            amount: paymentTransactionsInCommerce.amount,
            status: paymentTransactionsInCommerce.status,
            createdAt: paymentTransactionsInCommerce.createdAt,
        })
        .from(paymentTransactionsInCommerce)
        .innerJoin(ordersInCommerce, eq(ordersInCommerce.id, paymentTransactionsInCommerce.orderId))
        .where(eq(paymentTransactionsInCommerce.txnRef, txnRef))
        .limit(1);
    if (!row) return null;
    return { ...row, orderInfo: orderInfoOf(row.orderNumber), createdAt: new Date(row.createdAt) };
}

export interface GatewayResultInput {
    txnRef: string;
    outcome: GatewayOutcome;
    /** Số tiền VNPay báo (đã nhân 100); có thì phải khớp số tiền lượt thanh toán. */
    amountMinor: number | undefined;
    gatewayTxnNo: string | undefined;
    responseCode: string | undefined;
    bankCode: string | undefined;
    paidAt: Date | null;
    raw: unknown;
}

export type ApplyResult =
    | { status: 'PAID'; orderId: string }
    /** Thanh toán đến sau khi đơn đã huỷ: ghi nhận, đơn vẫn `CANCELLED`, cần hoàn tiền. */
    | { status: 'LATE_PAYMENT'; orderId: string }
    | { status: 'ALREADY_PAID'; orderId: string }
    | { status: 'FAILED_CANCELLED'; orderId: string }
    | { status: 'FAILED_IGNORED'; orderId: string }
    | { status: 'AMOUNT_MISMATCH'; orderId: string }
    | { status: 'TXN_NOT_FOUND' };

async function addNote(tx: Tx, orderId: string, status: string, reason: string): Promise<void> {
    // from == to: dòng ghi chú nội bộ, khách không thấy (xem lọc lịch sử ở orders.service).
    await tx.insert(orderStatusHistoriesInCommerce).values({
        orderId,
        fromStatus: status,
        toStatus: status,
        changedBy: null,
        reason,
    });
}

/**
 * Áp kết quả VNPay vào đơn. Idempotent: gọi lặp (Return URL, IPN, sweeper) cho cùng giao dịch không đổi gì thêm.
 * Khoá dòng đơn trước rồi mới tới dòng giao dịch, cùng thứ tự ở mọi nơi để không deadlock.
 */
export async function applyGatewayResult(input: GatewayResultInput): Promise<ApplyResult> {
    return db.transaction(async (tx): Promise<ApplyResult> => {
        const [ref] = await tx
            .select({ orderId: paymentTransactionsInCommerce.orderId })
            .from(paymentTransactionsInCommerce)
            .where(eq(paymentTransactionsInCommerce.txnRef, input.txnRef))
            .limit(1);
        if (!ref) return { status: 'TXN_NOT_FOUND' };

        const [order] = await tx
            .select({ id: ordersInCommerce.id, status: ordersInCommerce.status, paymentStatus: ordersInCommerce.paymentStatus })
            .from(ordersInCommerce)
            .where(eq(ordersInCommerce.id, ref.orderId))
            .for('update')
            .limit(1);
        const [txn] = await tx
            .select()
            .from(paymentTransactionsInCommerce)
            .where(eq(paymentTransactionsInCommerce.txnRef, input.txnRef))
            .for('update')
            .limit(1);
        if (!order || !txn) return { status: 'TXN_NOT_FOUND' };

        if (txn.status === 'SUCCESS') return { status: 'ALREADY_PAID', orderId: order.id };
        if (input.amountMinor !== undefined && input.amountMinor !== toMinor(txn.amount)) {
            return { status: 'AMOUNT_MISMATCH', orderId: order.id };
        }

        const fields = {
            gatewayTxnNo: input.gatewayTxnNo ?? null,
            responseCode: input.responseCode ?? null,
            bankCode: input.bankCode ?? null,
            rawPayload: input.raw ?? null,
            updatedAt: now(),
        };

        if (input.outcome === 'SUCCESS') {
            await tx
                .update(paymentTransactionsInCommerce)
                .set({ ...fields, status: 'SUCCESS', paidAt: (input.paidAt ?? new Date()).toISOString() })
                .where(eq(paymentTransactionsInCommerce.id, txn.id));

            if (order.paymentStatus === 'PAID') return { status: 'ALREADY_PAID', orderId: order.id };

            await tx
                .update(ordersInCommerce)
                .set({ paymentStatus: 'PAID', updatedAt: now() })
                .where(eq(ordersInCommerce.id, order.id));

            if (order.status === 'CANCELLED') {
                await addNote(tx, order.id, order.status, 'Nhận thanh toán VNPay sau khi đơn đã huỷ, cần hoàn tiền cho khách');
                return { status: 'LATE_PAYMENT', orderId: order.id };
            }
            await addNote(tx, order.id, order.status, 'Khách thanh toán VNPay thành công');
            return { status: 'PAID', orderId: order.id };
        }

        // Thất bại: chỉ lượt đang chờ mới được phép huỷ đơn; lượt đã thay thế hoặc hết hạn thì bỏ qua.
        if (txn.status !== 'PENDING') return { status: 'FAILED_IGNORED', orderId: order.id };

        await tx
            .update(paymentTransactionsInCommerce)
            .set({ ...fields, status: 'FAILED' })
            .where(eq(paymentTransactionsInCommerce.id, txn.id));

        if (order.status !== 'PENDING' || order.paymentStatus !== 'UNPAID') {
            return { status: 'FAILED_IGNORED', orderId: order.id };
        }

        await cancelUnpaidOrder(tx, order.id, 'Thanh toán VNPay không thành công, đơn tự huỷ');
        return { status: 'FAILED_CANCELLED', orderId: order.id };
    });
}

/** Huỷ đơn chờ xác nhận chưa thanh toán: trả tồn đã giữ, ghi lịch sử hệ thống. Gọi trong transaction đã khoá đơn. */
export async function cancelUnpaidOrder(tx: Tx, orderId: string, reason: string): Promise<void> {
    await releaseActiveReservations(tx, orderId);
    await tx
        .update(ordersInCommerce)
        .set({ status: 'CANCELLED', updatedAt: now() })
        .where(eq(ordersInCommerce.id, orderId));
    await tx.insert(orderStatusHistoriesInCommerce).values({
        orderId,
        fromStatus: 'PENDING',
        toStatus: 'CANCELLED',
        changedBy: null,
        reason,
    });
}

export interface OverdueCandidate {
    orderId: string;
    orderNumber: string;
    createdAt: Date;
    /** Lượt đang chờ (nếu có) để hỏi VNPay trước khi huỷ. */
    pendingTxnRef: string | null;
    pendingOrderInfo: string;
}

/** Đơn VNPay còn chờ thanh toán mà đã quá hạn 15 phút (có thể giới hạn một đơn). */
export async function findOverdueCandidates(at: Date, limit: number, orderId?: string): Promise<OverdueCandidate[]> {
    const cutoff = new Date(at.getTime() - PAYMENT_WINDOW_MINUTES * 60_000).toISOString();
    const rows = await db
        .select({
            orderId: ordersInCommerce.id,
            orderNumber: ordersInCommerce.orderNumber,
            createdAt: ordersInCommerce.createdAt,
            pendingTxnRef: paymentTransactionsInCommerce.txnRef,
        })
        .from(ordersInCommerce)
        .leftJoin(
            paymentTransactionsInCommerce,
            and(
                eq(paymentTransactionsInCommerce.orderId, ordersInCommerce.id),
                eq(paymentTransactionsInCommerce.status, 'PENDING'),
            ),
        )
        .where(
            and(
                eq(ordersInCommerce.paymentMethod, VNPAY_PROVIDER),
                eq(ordersInCommerce.status, 'PENDING'),
                eq(ordersInCommerce.paymentStatus, 'UNPAID'),
                lte(ordersInCommerce.createdAt, cutoff),
                orderId ? eq(ordersInCommerce.id, orderId) : undefined,
            ),
        )
        .orderBy(asc(ordersInCommerce.createdAt))
        .limit(limit);

    return rows.map((row) => ({
        orderId: row.orderId,
        orderNumber: row.orderNumber,
        createdAt: new Date(row.createdAt),
        pendingTxnRef: row.pendingTxnRef,
        pendingOrderInfo: orderInfoOf(row.orderNumber),
    }));
}

/**
 * Huỷ đơn VNPay quá hạn chưa trả: lượt đang chờ thành `EXPIRED`, đơn thành `CANCELLED`, trả tồn.
 * Kiểm tra lại điều kiện sau khi khoá đơn (khách có thể vừa trả tiền). Trả `true` nếu đã huỷ.
 */
export async function expireOverdueOrder(orderId: string, at: Date): Promise<boolean> {
    return db.transaction(async (tx) => {
        const [order] = await tx
            .select({
                status: ordersInCommerce.status,
                paymentMethod: ordersInCommerce.paymentMethod,
                paymentStatus: ordersInCommerce.paymentStatus,
                createdAt: ordersInCommerce.createdAt,
            })
            .from(ordersInCommerce)
            .where(eq(ordersInCommerce.id, orderId))
            .for('update')
            .limit(1);
        if (!order) return false;
        const state = { ...order, createdAtMs: Date.parse(order.createdAt) };
        if (!isPaymentOverdue(state, at.getTime())) return false;

        await tx
            .update(paymentTransactionsInCommerce)
            .set({ status: 'EXPIRED', updatedAt: now() })
            .where(and(eq(paymentTransactionsInCommerce.orderId, orderId), eq(paymentTransactionsInCommerce.status, 'PENDING')));
        await cancelUnpaidOrder(tx, orderId, 'Quá hạn thanh toán VNPay, đơn tự huỷ');
        return true;
    });
}

export type RefundResult = { status: 'OK' } | { status: 'ORDER_NOT_FOUND' } | { status: 'NOT_REFUNDABLE' };

/** Admin xác nhận đã hoàn tiền cho đơn đã huỷ mà khách đã trả: `payment_status` thành `REFUNDED`. */
export async function markRefunded(adminId: string, orderId: string, reason: string | null): Promise<RefundResult> {
    return db.transaction(async (tx): Promise<RefundResult> => {
        const [order] = await tx
            .select({ status: ordersInCommerce.status, paymentStatus: ordersInCommerce.paymentStatus })
            .from(ordersInCommerce)
            .where(eq(ordersInCommerce.id, orderId))
            .for('update')
            .limit(1);
        if (!order) return { status: 'ORDER_NOT_FOUND' };
        if (!needsRefund(order)) return { status: 'NOT_REFUNDABLE' };

        await tx
            .update(ordersInCommerce)
            .set({ paymentStatus: 'REFUNDED', updatedAt: now() })
            .where(eq(ordersInCommerce.id, orderId));
        await tx.insert(orderStatusHistoriesInCommerce).values({
            orderId,
            fromStatus: order.status,
            toStatus: order.status,
            changedBy: adminId,
            reason: reason ? `Đã hoàn tiền cho khách: ${reason}` : 'Đã hoàn tiền cho khách',
        });
        return { status: 'OK' };
    });
}

export interface PaymentSummary {
    txnRef: string;
    attempt: number;
    status: string;
    expiresAt: Date;
}

/** Lượt thanh toán đang chờ của đơn (nếu có), dùng cho nút "Thanh toán lại" và đếm ngược. */
export async function findPendingTransaction(orderId: string): Promise<PaymentSummary | null> {
    const [row] = await db
        .select({
            txnRef: paymentTransactionsInCommerce.txnRef,
            attempt: paymentTransactionsInCommerce.attempt,
            status: paymentTransactionsInCommerce.status,
            expiresAt: paymentTransactionsInCommerce.expiresAt,
        })
        .from(paymentTransactionsInCommerce)
        .where(and(eq(paymentTransactionsInCommerce.orderId, orderId), eq(paymentTransactionsInCommerce.status, 'PENDING')))
        .limit(1);
    return row ? { ...row, expiresAt: new Date(row.expiresAt) } : null;
}
