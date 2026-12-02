import { toMinor } from '../orders/orders.rules';

/** Khách có 15 phút kể từ lúc tạo đơn để trả tiền; hết hạn thì đơn bị huỷ và trả tồn. */
export const PAYMENT_WINDOW_MINUTES = 15;
const MINUTE_MS = 60 * 1000;

export const VNPAY_PROVIDER = 'VNPAY';

export type GatewayOutcome = 'SUCCESS' | 'FAILED';

/** Hạn thanh toán của đơn: cố định từ lúc tạo đơn, mọi lần thanh toán lại dùng chung hạn này. */
export function paymentDeadline(orderCreatedAtMs: number): Date {
    return new Date(orderCreatedAtMs + PAYMENT_WINDOW_MINUTES * MINUTE_MS);
}

/** Mã giao dịch gửi VNPay: mã đơn kèm số lần thử, không trùng trong ngày dù thanh toán lại. */
export const txnRefOf = (orderNumber: string, attempt: number): string => `${orderNumber}-${attempt}`;

/** VNPay yêu cầu nội dung tiếng Việt không dấu và không ký tự đặc biệt. */
export const orderInfoOf = (orderNumber: string): string =>
    `Thanh toan don hang ${orderNumber.replace(/[^A-Za-z0-9]/g, '')}`;

/** VNPay nhận số tiền đã nhân 100; `numeric(14,2)` của đơn nhân 100 chính là đơn vị nhỏ `toMinor`. */
export const toGatewayAmount = (amount: string): number => toMinor(amount);

/**
 * Quá hạn mà không hỏi được VNPay (lỗi mạng, phản hồi không kiểm chứng được) thì chờ thêm chừng này
 * rồi vẫn huỷ để khỏi giữ tồn mãi. Nếu khách lỡ trả tiền, thanh toán muộn vẫn được ghi nhận để hoàn tiền.
 */
export const EXPIRY_GRACE_MINUTES = 45;

export interface PaymentOrderState {
    paymentMethod: string;
    status: string;
    paymentStatus: string;
    /** Thời điểm tạo đơn (ms). */
    createdAtMs: number;
}

/** Đơn VNPay còn chờ khách trả tiền. */
export const isAwaitingPayment = (order: Pick<PaymentOrderState, 'paymentMethod' | 'status' | 'paymentStatus'>): boolean =>
    order.paymentMethod === VNPAY_PROVIDER && order.status === 'PENDING' && order.paymentStatus === 'UNPAID';

export const isPaymentOverdue = (order: PaymentOrderState, nowMs: number): boolean =>
    isAwaitingPayment(order) && nowMs >= paymentDeadline(order.createdAtMs).getTime();

/** Đã quá hạn đủ lâu để huỷ dù không kiểm chứng được với VNPay. */
export const isPastExpiryGrace = (order: PaymentOrderState, nowMs: number): boolean =>
    nowMs >= paymentDeadline(order.createdAtMs).getTime() + EXPIRY_GRACE_MINUTES * MINUTE_MS;

/** Khách còn bấm thanh toán (hoặc thanh toán lại) được. */
export const canPayOnline = (order: PaymentOrderState, nowMs: number): boolean =>
    isAwaitingPayment(order) && nowMs < paymentDeadline(order.createdAtMs).getTime();

/** Đơn đã huỷ nhưng tiền đã vào: admin cần hoàn tiền thủ công. */
export const needsRefund = (order: { status: string; paymentStatus: string }): boolean =>
    order.status === 'CANCELLED' && order.paymentStatus === 'PAID';

/** Đơn VNPay chưa trả tiền thì admin chưa được xác nhận (bắt đầu làm hoa). */
export const isPaymentBlockingConfirmation = (
    target: string,
    order: { paymentMethod: string; paymentStatus: string },
): boolean => target === 'CONFIRMED' && order.paymentMethod === VNPAY_PROVIDER && order.paymentStatus !== 'PAID';

/** Giao dịch chỉ thành công khi cả mã phản hồi và trạng thái giao dịch đều là `00`. */
export function outcomeOfVnpay(responseCode: string | undefined, transactionStatus: string | undefined): GatewayOutcome {
    return responseCode === '00' && transactionStatus === '00' ? 'SUCCESS' : 'FAILED';
}
