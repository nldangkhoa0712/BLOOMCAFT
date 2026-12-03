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

/** Admin chỉ sửa địa chỉ hoặc ngày giao khi chưa giao: cùng tập trạng thái với quyền huỷ đơn. */
export function canAdminEditDelivery(current: string): boolean {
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

/** Địa chỉ giao dạng bản chụp lưu trong đơn (không có nhãn của sổ địa chỉ). */
export interface ShippingAddress {
    recipientName: string;
    recipientPhone: string;
    province: string;
    ward: string | null;
    addressLine: string;
}

/** Đọc địa chỉ từ JSON của đơn; `null` nếu thiếu trường bắt buộc (dữ liệu cũ hoặc hỏng). */
export function readShippingAddress(value: unknown): ShippingAddress | null {
    if (typeof value !== 'object' || value === null) return null;
    const record = value as Record<string, unknown>;
    const { recipientName, recipientPhone, province, addressLine, ward } = record;
    if (
        typeof recipientName !== 'string' ||
        typeof recipientPhone !== 'string' ||
        typeof province !== 'string' ||
        typeof addressLine !== 'string'
    ) {
        return null;
    }
    return { recipientName, recipientPhone, province, ward: typeof ward === 'string' ? ward : null, addressLine };
}

export function isSameShippingAddress(a: ShippingAddress, b: ShippingAddress): boolean {
    return (
        a.recipientName === b.recipientName &&
        a.recipientPhone === b.recipientPhone &&
        a.province === b.province &&
        (a.ward ?? null) === (b.ward ?? null) &&
        a.addressLine === b.addressLine
    );
}

function formatAddress(address: ShippingAddress | null): string {
    if (address === null) return '(không đọc được)';
    const place = [address.addressLine, address.ward, address.province].filter((part) => part).join(', ');
    return `${address.recipientName} - ${address.recipientPhone} - ${place}`;
}

export interface DeliverySnapshot {
    address: ShippingAddress | null;
    deliveryDate: string;
}

/** Nội dung ghi vào lịch sử đơn khi sửa thông tin giao; chỉ nhắc phần có thay đổi. */
export function describeDeliveryChange(input: {
    reason: string;
    before: DeliverySnapshot;
    after: DeliverySnapshot;
}): string {
    const { reason, before, after } = input;
    const parts = [`Sửa thông tin giao. Lý do: ${reason}.`];
    if (before.deliveryDate !== after.deliveryDate) {
        parts.push(`Ngày giao: ${before.deliveryDate} → ${after.deliveryDate}.`);
    }
    const addressChanged =
        before.address === null || after.address === null
            ? before.address !== after.address
            : !isSameShippingAddress(before.address, after.address);
    if (addressChanged) {
        parts.push(`Địa chỉ: ${formatAddress(before.address)} → ${formatAddress(after.address)}.`);
    }
    return parts.join(' ');
}

/** COD hoàn thành thì coi là đã thu tiền; đơn huỷ giữ nguyên trạng thái thanh toán (UNPAID). */
export function paymentStatusAfter(target: OrderStatus, paymentMethod: string, current: string): string {
    return target === 'COMPLETED' && paymentMethod === 'COD' && current === 'UNPAID' ? 'PAID' : current;
}

export interface RequiredReservation {
    /** `p:<productId>` hoặc `i:<ingredientId>`. */
    key: string;
    /** Số lượng cần giữ chỗ, đơn vị nghìn (số nguyên) để so sánh chính xác với `numeric(12,3)`. */
    thousandths: number;
}

export interface ReservationShortfall {
    key: string;
    required: number;
    active: number;
}

/** Các mục cần giữ chỗ mà tổng reservation ACTIVE không đủ (kể cả thiếu hẳn). Danh sách rỗng nghĩa là đủ. */
export function findReservationShortfalls(
    required: readonly RequiredReservation[],
    active: readonly RequiredReservation[],
): ReservationShortfall[] {
    const need = new Map<string, number>();
    for (const entry of required) need.set(entry.key, (need.get(entry.key) ?? 0) + entry.thousandths);
    const have = new Map<string, number>();
    for (const entry of active) have.set(entry.key, (have.get(entry.key) ?? 0) + entry.thousandths);

    const shortfalls: ReservationShortfall[] = [];
    for (const [key, requiredQty] of need) {
        const activeQty = have.get(key) ?? 0;
        if (activeQty < requiredQty) shortfalls.push({ key, required: requiredQty, active: activeQty });
    }
    return shortfalls;
}
