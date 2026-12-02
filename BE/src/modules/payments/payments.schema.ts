import { z } from 'zod';

/** Toàn bộ tham số `vnp_*` trang Return nhận từ VNPay, gửi nguyên vẹn để BE kiểm tra chữ ký. */
export const confirmVnpaySchema = z
    .object({
        params: z.record(z.string().max(100), z.string().max(500)),
    })
    .strict();

export type ConfirmVnpayInput = z.infer<typeof confirmVnpaySchema>;
