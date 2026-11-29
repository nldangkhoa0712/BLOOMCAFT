import { z } from 'zod';
import { MAX_STOCK_QUANTITY } from './admin-stock.rules';

export const ADMIN_STOCK_PAGE_SIZE = 20;

const noteSchema = z.string().trim().min(1).max(500);

export const stockProductParamsSchema = z.object({ productId: z.string().uuid() });

export const stockListQuerySchema = z
    .object({
        page: z.coerce.number().int().positive().default(1),
        limit: z.coerce.number().int().positive().max(100).default(ADMIN_STOCK_PAGE_SIZE),
        search: z.string().trim().min(1).max(200).optional(),
        /** `IN`: còn hàng (tồn khả dụng > 0); `OUT`: hết hàng hoặc chưa có dòng tồn kho. */
        stock: z.enum(['IN', 'OUT']).optional(),
    })
    .strict();

export const stockLedgerQuerySchema = z
    .object({
        page: z.coerce.number().int().positive().default(1),
        limit: z.coerce.number().int().positive().max(100).default(ADMIN_STOCK_PAGE_SIZE),
    })
    .strict();

export const receiveStockSchema = z
    .object({
        quantity: z.number().int().min(1).max(MAX_STOCK_QUANTITY),
        note: noteSchema.optional(),
    })
    .strict();

/** Kiểm kê: đặt lại tồn thực tế; bắt buộc có lý do để sổ giao dịch truy vết được. */
export const adjustStockSchema = z
    .object({
        newOnHandQty: z.number().int().min(0).max(MAX_STOCK_QUANTITY),
        note: noteSchema,
    })
    .strict();

export type StockListQuery = z.infer<typeof stockListQuerySchema>;
export type StockLedgerQuery = z.infer<typeof stockLedgerQuerySchema>;
export type ReceiveStockInput = z.infer<typeof receiveStockSchema>;
export type AdjustStockInput = z.infer<typeof adjustStockSchema>;
