import type { AxiosInstance } from 'axios'
import { z } from 'zod'

import type {
  AdminUserDetail,
  AdminUserListParams,
  AdminUserListResult,
  AssignableRole,
} from '@/features/admin/types/adminUser'
import { paginationMetaSchema } from '@/features/orders/api/orderService'
import { apiClient } from '@/shared/api/client'
import { apiSuccessSchema } from '@/shared/api/contracts'
import { normalizeApiError } from '@/shared/api/errors'

const userStatusSchema = z.enum(['ACTIVE', 'BLOCKED', 'INACTIVE'])

const userSummarySchema = z.object({
  createdAt: z.string(),
  email: z.string(),
  fullName: z.string(),
  id: z.string().uuid(),
  lastLoginAt: z.string().nullable(),
  orderCount: z.number().int().nonnegative(),
  phone: z.string().nullable(),
  roles: z.array(z.string()),
  status: userStatusSchema,
})

const userDetailSchema = userSummarySchema.extend({
  actions: z.object({ canLock: z.boolean(), canUnlock: z.boolean() }),
  addresses: z.array(
    z.object({
      addressLine: z.string(),
      id: z.string(),
      isDefault: z.boolean(),
      label: z.string().nullable(),
      province: z.string(),
      recipientName: z.string(),
      recipientPhone: z.string(),
      ward: z.string().nullable(),
    }),
  ),
  isSelf: z.boolean(),
})

const listResponseSchema = apiSuccessSchema(z.array(userSummarySchema)).extend({ meta: paginationMetaSchema })
const detailResponseSchema = apiSuccessSchema(userDetailSchema)

const usersPath = '/api/v1/admin/users'

export function createAdminUserService(client: AxiosInstance) {
  async function run<T>(request: () => Promise<{ data: unknown }>, parse: (data: unknown) => T): Promise<T> {
    try {
      return parse((await request()).data)
    } catch (error) {
      throw normalizeApiError(error)
    }
  }

  const parseDetail = (data: unknown): AdminUserDetail => detailResponseSchema.parse(data).data
  const userPath = (userId: string) => `${usersPath}/${encodeURIComponent(userId)}`

  return {
    get: (userId: string) => run(() => client.get(userPath(userId)), parseDetail),

    list: (params: AdminUserListParams = {}) =>
      run(
        () => client.get(usersPath, { params }),
        (data): AdminUserListResult => {
          const parsed = listResponseSchema.parse(data)
          return { meta: parsed.meta, users: parsed.data }
        },
      ),

    /** Đặt tập vai trò cấp thêm (ADMIN, FLORIST); `CUSTOMER` luôn được giữ nên không gửi. */
    updateRoles: (userId: string, roles: AssignableRole[]) =>
      run(() => client.put(`${userPath(userId)}/roles`, { roles }), parseDetail),

    lock: (userId: string) => run(() => client.post(`${userPath(userId)}/lock`), parseDetail),

    unlock: (userId: string) => run(() => client.post(`${userPath(userId)}/unlock`), parseDetail),
  }
}

export const adminUserService = createAdminUserService(apiClient)
