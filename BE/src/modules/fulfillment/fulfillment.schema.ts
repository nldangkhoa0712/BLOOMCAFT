import { z } from 'zod';
import { ITEM_TYPES, JOURNEY_STATUSES, MAX_PHOTO_CAPTION_LENGTH, STEP_CODES, WORK_GROUPS } from './fulfillment.rules';

export const JOURNEYS_PAGE_SIZE = 20;

const optionalNote = z.string().trim().min(1).max(500).optional();

export const journeyParamsSchema = z.object({ journeyId: z.string().uuid() });
export const stepParamsSchema = z.object({ journeyId: z.string().uuid(), stepCode: z.enum(STEP_CODES) });
export const photoParamsSchema = z.object({ journeyId: z.string().uuid(), photoId: z.string().uuid() });

/** Đổi cờ công khai của một ảnh đã tải lên. */
export const photoVisibilitySchema = z.object({ isPublic: z.boolean() }).strict();
export type PhotoVisibilityInput = z.infer<typeof photoVisibilitySchema>;

export const journeyListQuerySchema = z
    .object({
        page: z.coerce.number().int().positive().default(1),
        limit: z.coerce.number().int().positive().max(100).default(JOURNEYS_PAGE_SIZE),
        status: z.enum(JOURNEY_STATUSES).optional(),
        assigned: z.enum(['true', 'false']).transform((value) => value === 'true').optional(),
        /** `true`: chỉ hành trình còn đang làm (chưa bắt đầu, đang làm, chờ kiểm tra), bỏ qua đã sẵn sàng, xong và huỷ. */
        open: z.enum(['true', 'false']).transform((value) => value === 'true').optional(),
        /** Nhóm công việc: NEW (chưa bắt đầu), DOING (đang làm, chờ QC), DONE (sẵn sàng hoặc đã bàn giao). */
        group: z.enum(WORK_GROUPS).optional(),
        /** Loại dòng đơn: bó hoa thiết kế AI (CUSTOM) hoặc sản phẩm có sẵn (STANDARD). */
        itemType: z.enum(ITEM_TYPES).optional(),
        floristId: z.string().uuid().optional(),
        search: z.string().trim().min(1).max(100).optional(),
    })
    .strict();

export const assignSchema = z.object({ floristId: z.string().uuid(), note: optionalNote }).strict();

export const stepActionSchema = z.object({ note: optionalNote }).strict();

/** Từ chối bắt buộc có ghi chú (khớp ràng buộc `ck_qc_rejection_reason` của DB). */
export const qcSchema = z
    .object({ result: z.enum(['APPROVED', 'REJECTED']), remarks: optionalNote })
    .strict()
    .refine((value) => value.result !== 'REJECTED' || value.remarks !== undefined, {
        message: 'Cần nhập ghi chú khi từ chối',
        path: ['remarks'],
    });

/** Form-data của ảnh: mọi giá trị là chuỗi nên `isPublic` nhận `true` hoặc `false`. */
export const photoBodySchema = z
    .object({
        caption: z.string().trim().max(MAX_PHOTO_CAPTION_LENGTH).optional(),
        isPublic: z
            .enum(['true', 'false'])
            .default('false')
            .transform((value) => value === 'true'),
    })
    .strict();

export type JourneyListQuery = z.infer<typeof journeyListQuerySchema>;
export type AssignInput = z.infer<typeof assignSchema>;
export type StepActionInput = z.infer<typeof stepActionSchema>;
export type QcInput = z.infer<typeof qcSchema>;
export type PhotoBodyInput = z.infer<typeof photoBodySchema>;
