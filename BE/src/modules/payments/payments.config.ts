import { getEnv } from '../../configs/env';

export interface VnpayConfig {
    tmnCode: string;
    hashSecret: string;
    /** URL trang thanh toán của VNPay (`.../paymentv2/vpcpay.html`). */
    paymentUrl: string;
    /** API hỏi kết quả giao dịch (`querydr`). */
    apiUrl: string;
    /** Trang FE VNPay đưa khách về sau khi trả tiền. */
    returnUrl: string;
}

const API_PATH = '/merchant_webapi/api/transaction';

/** Cấu hình VNPay; `null` khi chưa đặt đủ `VNPAY_TMN_CODE`, `VNPAY_HASH_SECRET` và `VNPAY_URL`. */
export function getVnpayConfig(): VnpayConfig | null {
    const env = getEnv();
    if (!env.VNPAY_TMN_CODE || !env.VNPAY_HASH_SECRET || !env.VNPAY_URL) return null;

    return {
        tmnCode: env.VNPAY_TMN_CODE,
        hashSecret: env.VNPAY_HASH_SECRET,
        paymentUrl: env.VNPAY_URL,
        apiUrl: env.VNPAY_API_URL ?? `${new URL(env.VNPAY_URL).origin}${API_PATH}`,
        returnUrl: env.VNPAY_RETURN_URL ?? `${env.CORS_ORIGIN.replace(/\/+$/, '')}/payment/vnpay-return`,
    };
}

export const isVnpayConfigured = (): boolean => getVnpayConfig() !== null;
