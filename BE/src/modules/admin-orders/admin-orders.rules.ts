export const ORDER_STATUSES = ['PENDING', 'CONFIRMED', 'PROCESSING', 'SHIPPING', 'COMPLETED', 'CANCELLED'] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const PAYMENT_STATUSES = ['UNPAID', 'PAID', 'FAILED', 'REFUNDED'] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

/** Admin chỉ đi tiến từng bước; trạng thái cuối (COMPLETED, CANCELLED) không có bước kế tiếp. */
const NEXT_STATUS: Record<OrderStatus, OrderStatus | null> = {
    PENDING: 'CONFIRMED',
    CONFIRMED: 'PROCESSING',
    PROCESSING: 'SHIPPING',
    SHIPPING: 'COMPLETED',
    COMPLETED: null,
    CANCELLED: null,
};

/** Admin huỷ được ở PENDING, CONFIRMED, PROCESSING; từ SHIPPING trở đi thì không. */
const ADMIN_CANCELLABLE: ReadonlySet<string> = new Set<OrderStatus>(['PENDING', 'CONFIRMED', 'PROCESSING']);

const isOrderStatus = (value: string): value is OrderStatus => (ORDER_STATUSES as readonly string[]).includes(value);

export function nextStatusOf(current: string): OrderStatus | null {
    return isOrderStatus(current) ? NEXT_STATUS[current] : null;
}

export function canAdminCancel(current: string): boolean {
    return ADMIN_CANCELLABLE.has(current);
}

export function isValidTransition(current: string, target: OrderStatus): boolean {
    if (target === 'CANCELLED') return canAdminCancel(current);
    return nextStatusOf(current) === target;
}

export interface AllowedTransitions {
    next: OrderStatus | null;
    canCancel: boolean;
}

export function allowedTransitions(current: string): AllowedTransitions {
    return { next: nextStatusOf(current), canCancel: canAdminCancel(current) };
}

/** COD hoàn thành thì coi là đã thu tiền; đơn huỷ giữ nguyên trạng thái thanh toán (UNPAID). */
export function paymentStatusAfter(target: OrderStatus, paymentMethod: string, current: string): string {
    return target === 'COMPLETED' && paymentMethod === 'COD' && current === 'UNPAID' ? 'PAID' : current;
}
