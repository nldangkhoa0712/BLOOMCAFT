import { z } from 'zod';

/** Bỏ khoảng trắng, dấu chấm, gạch ngang và ngoặc để lưu số điện thoại ở dạng thống nhất. */
export function normalizePhone(value: string): string {
    return value.replace(/[\s.\-()]/g, '');
}

/** Số điện thoại Việt Nam: bắt đầu bằng 0 hoặc +84, tổng 10-11 chữ số (không tính dấu +). */
export const phoneSchema = z
    .string()
    .trim()
    .transform(normalizePhone)
    .pipe(z.string().regex(/^(?:\+84|0)\d{9,10}$/, 'Số điện thoại không hợp lệ'));
