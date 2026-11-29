import type { AxiosInstance } from 'axios'
import { z } from 'zod'

import type { Cart } from '@/features/cart/types/cart'
import { apiClient } from '@/shared/api/client'
import { apiSuccessSchema } from '@/shared/api/contracts'
import { normalizeApiError } from '@/shared/api/errors'

const cartItemSchema = z.object({
  availableQuantity: z.number().int().nonnegative(),
  image: z.object({ altText: z.string().nullable(), secureUrl: z.string().url() }).nullable(),
  lineTotal: z.string(),
  maxQuantity: z.number().int().nonnegative(),
  name: z.string(),
  price: z.string(),
  productId: z.string().uuid(),
  quantity: z.number().int().positive(),
  slug: z.string(),
  status: z.enum(['INSUFFICIENT_STOCK', 'OK', 'OUT_OF_STOCK', 'UNAVAILABLE']),
})

export const cartSchema = z.object({
  hasIssues: z.boolean(),
  itemCount: z.number().int().nonnegative(),
  items: z.array(cartItemSchema),
  subtotal: z.string(),
})

const cartResponseSchema = apiSuccessSchema(cartSchema)

const cartPath = '/api/v1/cart'

export function createCartService(client: AxiosInstance) {
  async function request(run: () => Promise<{ data: unknown }>): Promise<Cart> {
    try {
      const response = await run()
      return cartResponseSchema.parse(response.data).data
    } catch (error) {
      throw normalizeApiError(error)
    }
  }

  return {
    addItem: (productId: string, quantity: number) =>
      request(() => client.post(`${cartPath}/items`, { productId, quantity })),

    clear: () => request(() => client.delete(cartPath)),

    getCart: () => request(() => client.get(cartPath)),

    removeItem: (productId: string) =>
      request(() => client.delete(`${cartPath}/items/${encodeURIComponent(productId)}`)),

    setQuantity: (productId: string, quantity: number) =>
      request(() => client.patch(`${cartPath}/items/${encodeURIComponent(productId)}`, { quantity })),
  }
}

export const cartService = createCartService(apiClient)
