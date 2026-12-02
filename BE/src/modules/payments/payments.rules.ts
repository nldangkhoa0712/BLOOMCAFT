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

/** Giao dịch chỉ thành công khi cả mã phản hồi và trạng thái giao dịch đều là `00`. */
export function outcomeOfVnpay(responseCode: string | undefined, transactionStatus: string | undefined): GatewayOutcome {
    return responseCode === '00' && transactionStatus === '00' ? 'SUCCESS' : 'FAILED';
}
