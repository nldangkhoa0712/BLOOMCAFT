import { z } from 'zod';
import { USER_STATUSES } from './admin-users.rules';

export const ADMIN_USERS_PAGE_SIZE = 20;

export const adminUserParamsSchema = z.object({ userId: z.string().uuid() });

export const adminUserListQuerySchema = z
    .object({
        page: z.coerce.number().int().positive().default(1),
        limit: z.coerce.number().int().positive().max(100).default(ADMIN_USERS_PAGE_SIZE),
        search: z.string().trim().min(1).max(200).optional(),
        status: z.enum(USER_STATUSES).optional(),
    })
    .strict();

export type AdminUserListQuery = z.infer<typeof adminUserListQuerySchema>;
