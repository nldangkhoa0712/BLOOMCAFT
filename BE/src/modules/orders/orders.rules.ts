import { randomInt } from 'node:crypto';
import { resolveLineStatus, maxPurchasableQuantity, type CartLineStatus } from '../cart/cart.rules';

/** Phí ship cố định (VND) và ngưỡng tạm tính để được miễn phí. */
export const STANDARD_SHIPPING_FEE = 30_000;
export const FREE_SHIPPING_THRESHOLD = 500_000;

/** Ngày giao: từ ngày mai tới tối đa 30 ngày kể từ hôm nay (giờ Việt Nam). */
export const MAX_DELIVERY_DAYS_AHEAD = 30;

const VIETNAM_OFFSET_MS = 7 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

/** Bỏ O, 0, I, 1 để mã đơn không bị đọc nhầm. */
const ORDER_NUMBER_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const ORDER_NUMBER_SUFFIX_LENGTH = 4;
export const ORDER_NUMBER_MAX_ATTEMPTS = 5;

/** VND dùng numeric(14,2): tính bằng đơn vị nhỏ (x100) để tránh sai số số thực khi cộng. */
export const toMinor = (value: string): number => Math.round(Number(value) * 100);
export const fromMinor = (value: number): string => (value / 100).toFixed(2);

const pad2 = (value: number): string => String(value).padStart(2, '0');

/** Ngày hiện tại theo giờ Việt Nam, dạng `YYYY-MM-DD`. */
export function vietnamToday(now: Date): string {
    return new Date(now.getTime() + VIETNAM_OFFSET_MS).toISOString().slice(0, 10);
}

export function addDays(date: string, days: number): string {
    return new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

export function deliveryDateRange(now: Date): { min: string; max: string } {
    const today = vietnamToday(now);
    return { min: addDays(today, 1), max: addDays(today, MAX_DELIVERY_DAYS_AHEAD) };
}

/** `YYYY-MM-DD` hợp lệ và nằm trong khoảng cho phép (so sánh chuỗi ISO là so sánh theo thời gian). */
export function isDeliveryDateAllowed(date: string, now: Date): boolean {
    const { min, max } = deliveryDateRange(now);
    return date >= min && date <= max;
}

/** Mã đơn `BC-YYMMDD-XXXX` theo ngày hiện tại ở giờ Việt Nam. */
export function generateOrderNumber(now: Date, pick: (size: number) => number = randomInt): string {
    const [year, month, day] = vietnamToday(now).split('-') as [string, string, string];
    const suffix = Array.from(
        { length: ORDER_NUMBER_SUFFIX_LENGTH },
        () => ORDER_NUMBER_ALPHABET[pick(ORDER_NUMBER_ALPHABET.length)],
    ).join('');
    return `BC-${year.slice(2)}${month}${day}-${suffix}`;
}

export function shippingFeeMinor(subtotalMinor: number): number {
    if (subtotalMinor <= 0) return 0;
    return subtotalMinor >= FREE_SHIPPING_THRESHOLD * 100 ? 0 : STANDARD_SHIPPING_FEE * 100;
}

export interface OrderTotals {
    subtotal: string;
    shippingFee: string;
    discountAmount: string;
    totalAmount: string;
}

/** `discount_amount` luôn là 0 cho tới khi có mã giảm giá (CS-01). */
export function computeTotals(subtotalMinor: number): OrderTotals {
    const fee = shippingFeeMinor(subtotalMinor);
    return {
        subtotal: fromMinor(subtotalMinor),
        shippingFee: fromMinor(fee),
        discountAmount: fromMinor(0),
        totalAmount: fromMinor(subtotalMinor + fee),
    };
}

export interface OrderLineInput {
    productId: string;
    name: string;
    price: string;
    quantity: number;
    productActive: boolean;
    available: number;
}

export interface StockIssue {
    productId: string;
    name: string;
    requestedQuantity: number;
    availableQuantity: number;
    maxQuantity: number;
    status: Exclude<CartLineStatus, 'OK'>;
}

/** Các dòng không đặt được: ngừng bán, hết hàng hoặc vượt tồn khả dụng. */
export function findStockIssues(lines: OrderLineInput[]): StockIssue[] {
    const issues: StockIssue[] = [];

    for (const line of lines) {
        const status = resolveLineStatus({
            productActive: line.productActive,
            available: line.available,
            quantity: line.quantity,
        });
        if (status === 'OK') continue;

        issues.push({
            productId: line.productId,
            name: line.name,
            requestedQuantity: line.quantity,
            availableQuantity: line.productActive ? line.available : 0,
            maxQuantity: line.productActive ? maxPurchasableQuantity(line.available) : 0,
            status,
        });
    }

    return issues;
}

export function subtotalMinorOf(lines: Array<Pick<OrderLineInput, 'price' | 'quantity'>>): number {
    return lines.reduce((sum, line) => sum + toMinor(line.price) * line.quantity, 0);
}

/** Khách chỉ tự huỷ được khi đơn còn chờ xác nhận. */
export function canCustomerCancel(status: string): boolean {
    return status === 'PENDING';
}
