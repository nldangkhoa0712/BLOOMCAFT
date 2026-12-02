import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import type { VnpayConfig } from './payments.config';

const VIETNAM_OFFSET_MS = 7 * 60 * 60 * 1000;
const VNPAY_VERSION = '2.1.0';
const QUERY_TIMEOUT_MS = 15_000;

export type VnpayParams = Record<string, string>;

/** Mã hoá giống `urlencode` của PHP (khoảng trắng thành `+`), đúng cách VNPay ký. */
const phpUrlencode = (value: string): string =>
    encodeURIComponent(value)
        .replace(/[!'()*~]/g, (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`)
        .replace(/%20/g, '+');

/** Chuỗi cần ký: tham số sắp theo tên, `key=value` đã mã hoá, nối bằng `&`. Bỏ các tham số chữ ký. */
export function buildSignData(params: VnpayParams): string {
    return Object.keys(params)
        .filter((key) => key !== 'vnp_SecureHash' && key !== 'vnp_SecureHashType')
        .filter((key) => params[key] !== undefined && params[key] !== '')
        .sort()
        .map((key) => `${phpUrlencode(key)}=${phpUrlencode(params[key]!)}`)
        .join('&');
}

export const hmacSha512 = (secret: string, data: string): string =>
    createHmac('sha512', secret).update(Buffer.from(data, 'utf-8')).digest('hex');

export const signParams = (params: VnpayParams, secret: string): string => hmacSha512(secret, buildSignData(params));

function safeEqualHex(left: string, right: string): boolean {
    const a = Buffer.from(left.toLowerCase(), 'utf-8');
    const b = Buffer.from(right.toLowerCase(), 'utf-8');
    return a.length === b.length && timingSafeEqual(a, b);
}

/** Kiểm tra chữ ký của dữ liệu VNPay gửi về (Return URL, IPN). */
export function verifyParams(params: VnpayParams, secret: string): boolean {
    const received = params['vnp_SecureHash'];
    if (!received) return false;
    return safeEqualHex(signParams(params, secret), received);
}

/** Ngày giờ theo giờ Việt Nam, dạng `yyyyMMddHHmmss` mà VNPay yêu cầu. */
export function formatVnpayDate(date: Date): string {
    return new Date(date.getTime() + VIETNAM_OFFSET_MS)
        .toISOString()
        .replace(/[-:T]/g, '')
        .slice(0, 14);
}

/** Đọc lại `yyyyMMddHHmmss` (giờ Việt Nam) thành thời điểm UTC; `null` nếu sai định dạng. */
export function parseVnpayDate(value: string | undefined): Date | null {
    if (!value || !/^\d{14}$/.test(value)) return null;
    const iso = `${value.slice(0, 4)}-${value.slice(4, 6)}-${value.slice(6, 8)}T${value.slice(8, 10)}:${value.slice(10, 12)}:${value.slice(12, 14)}+07:00`;
    const parsed = new Date(iso);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
}

/** VNPay chỉ nhận IP dài 7-45 ký tự; `::1` và IPv4-mapped IPv6 được quy về IPv4. */
export function normalizeClientIp(ip: string | undefined): string {
    if (!ip || ip === '::1') return '127.0.0.1';
    const mapped = ip.replace(/^::ffff:/i, '');
    return mapped.length >= 7 && mapped.length <= 45 ? mapped : '127.0.0.1';
}

export interface PaymentUrlInput {
    txnRef: string;
    /** Số tiền đã nhân 100. */
    amount: number;
    orderInfo: string;
    ipAddress: string;
    createdAt: Date;
    expiresAt: Date;
}

/** Tạo đường dẫn chuyển khách sang trang thanh toán VNPay. */
export function buildPaymentUrl(config: VnpayConfig, input: PaymentUrlInput): string {
    const params: VnpayParams = {
        vnp_Version: VNPAY_VERSION,
        vnp_Command: 'pay',
        vnp_TmnCode: config.tmnCode,
        vnp_Amount: String(input.amount),
        vnp_CreateDate: formatVnpayDate(input.createdAt),
        vnp_CurrCode: 'VND',
        vnp_IpAddr: normalizeClientIp(input.ipAddress),
        vnp_Locale: 'vn',
        vnp_OrderInfo: input.orderInfo,
        vnp_OrderType: 'other',
        vnp_ReturnUrl: config.returnUrl,
        vnp_ExpireDate: formatVnpayDate(input.expiresAt),
        vnp_TxnRef: input.txnRef,
    };
    const signature = signParams(params, config.hashSecret);
    return `${config.paymentUrl}?${buildSignData(params)}&vnp_SecureHash=${signature}`;
}

export interface GatewayQueryResult {
    /** `00` là truy vấn thành công; mã khác nghĩa là VNPay không trả được kết quả. */
    responseCode: string;
    transactionStatus?: string | undefined;
    transactionNo?: string | undefined;
    bankCode?: string | undefined;
    amount?: number | undefined;
    payDate?: string | undefined;
    raw: Record<string, unknown>;
}

export type GatewayQueryFn = (config: VnpayConfig, input: { txnRef: string; transactionDate: Date; ipAddress: string; orderInfo: string }) => Promise<GatewayQueryResult | null>;

/** Hỏi VNPay kết quả một giao dịch (`querydr`). Trả `null` khi không liên lạc được hoặc chữ ký phản hồi sai. */
export const queryTransaction: GatewayQueryFn = async (config, input) => {
    const requestId = randomUUID().replace(/-/g, '').slice(0, 32);
    const createDate = formatVnpayDate(new Date());
    const transactionDate = formatVnpayDate(input.transactionDate);
    const ipAddr = normalizeClientIp(input.ipAddress);

    const signData = [requestId, VNPAY_VERSION, 'querydr', config.tmnCode, input.txnRef, transactionDate, createDate, ipAddr, input.orderInfo].join('|');

    const body = {
        vnp_RequestId: requestId,
        vnp_Version: VNPAY_VERSION,
        vnp_Command: 'querydr',
        vnp_TmnCode: config.tmnCode,
        vnp_TxnRef: input.txnRef,
        vnp_OrderInfo: input.orderInfo,
        vnp_TransactionDate: transactionDate,
        vnp_CreateDate: createDate,
        vnp_IpAddr: ipAddr,
        vnp_SecureHash: hmacSha512(config.hashSecret, signData),
    };

    try {
        const response = await fetch(config.apiUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body),
            signal: AbortSignal.timeout(QUERY_TIMEOUT_MS),
        });
        if (!response.ok) return null;

        const data = (await response.json()) as Record<string, string | undefined>;
        const responseCode = data['vnp_ResponseCode'];
        if (!responseCode) return null;

        // Chỉ tin phản hồi khi chữ ký khớp (thứ tự trường theo tài liệu `querydr`).
        if (!verifyQueryResponse(data, config.hashSecret)) return null;

        const amount = Number(data['vnp_Amount']);
        return {
            responseCode,
            transactionStatus: data['vnp_TransactionStatus'],
            transactionNo: data['vnp_TransactionNo'],
            bankCode: data['vnp_BankCode'],
            amount: Number.isFinite(amount) ? amount : undefined,
            payDate: data['vnp_PayDate'],
            raw: data,
        };
    } catch {
        return null;
    }
};

const QUERY_RESPONSE_FIELDS = [
    'vnp_ResponseId',
    'vnp_Command',
    'vnp_ResponseCode',
    'vnp_Message',
    'vnp_TmnCode',
    'vnp_TxnRef',
    'vnp_Amount',
    'vnp_BankCode',
    'vnp_PayDate',
    'vnp_TransactionNo',
    'vnp_TransactionType',
    'vnp_TransactionStatus',
    'vnp_OrderInfo',
    'vnp_PromotionCode',
    'vnp_PromotionAmount',
] as const;

/** Kiểm tra chữ ký phản hồi `querydr`: các trường nối bằng `|`, trường vắng coi là rỗng. */
export function verifyQueryResponse(data: Record<string, string | undefined>, secret: string): boolean {
    const received = data['vnp_SecureHash'];
    if (!received) return false;
    const signData = QUERY_RESPONSE_FIELDS.map((field) => data[field] ?? '').join('|');
    return safeEqualHex(hmacSha512(secret, signData), received);
}
