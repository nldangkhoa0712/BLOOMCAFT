import type { AxiosInstance } from 'axios'
import { z } from 'zod'

import type {
  CreateRecipePayload,
  RecipeDetail,
  RecipeListParams,
  RecipeListResult,
  SetRecipeProductsPayload,
  UpdateRecipePayload,
} from '@/features/admin/types/adminRecipe'
import { paginationMetaSchema } from '@/features/orders/api/orderService'
import { apiClient } from '@/shared/api/client'
import { apiSuccessSchema, statusSuccessSchema } from '@/shared/api/contracts'
import { normalizeApiError } from '@/shared/api/errors'

const sourceSchema = z.enum(['AI_CUSTOM', 'STANDARD'])

const recipeFields = {
  createdAt: z.string(),
  id: z.string().uuid(),
  isFeasible: z.boolean(),
  laborCost: z.string(),
  materialCost: z.string(),
  name: z.string(),
  recipeCode: z.string(),
  recipeSource: sourceSchema,
  sellingPrice: z.string(),
}

const recipeSummarySchema = z.object({
  ...recipeFields,
  itemCount: z.number().int().nonnegative(),
  productCount: z.number().int().nonnegative(),
})

const recipeDetailSchema = z.object({
  ...recipeFields,
  editable: z.boolean(),
  feasibleNow: z.boolean(),
  items: z.array(
    z.object({
      active: z.boolean(),
      availableQty: z.string(),
      code: z.string(),
      currentUnitCost: z.string(),
      enough: z.boolean(),
      ingredientId: z.string().uuid(),
      ingredientType: z.enum(['ACCESSORY', 'FLOWER', 'WRAPPING']),
      isSubstitution: z.boolean(),
      name: z.string(),
      quantity: z.string(),
      unit: z.string(),
      unitCostSnapshot: z.string(),
    }),
  ),
  products: z.array(
    z.object({
      isDefault: z.boolean(),
      name: z.string(),
      productId: z.string().uuid(),
      sku: z.string(),
      status: z.enum(['ACTIVE', 'DRAFT', 'INACTIVE']),
    }),
  ),
})

const listResponseSchema = apiSuccessSchema(z.array(recipeSummarySchema)).extend({ meta: paginationMetaSchema })
const detailResponseSchema = apiSuccessSchema(recipeDetailSchema)

const recipesPath = '/api/v1/admin/recipes'

export function createAdminRecipeService(client: AxiosInstance) {
  async function run<T>(request: () => Promise<{ data: unknown }>, parse: (data: unknown) => T): Promise<T> {
    try {
      return parse((await request()).data)
    } catch (error) {
      throw normalizeApiError(error)
    }
  }

  const parseDetail = (data: unknown): RecipeDetail => detailResponseSchema.parse(data).data
  const recipePath = (recipeId: string) => `${recipesPath}/${encodeURIComponent(recipeId)}`

  return {
    create: (payload: CreateRecipePayload) => run(() => client.post(recipesPath, payload), parseDetail),

    get: (recipeId: string) => run(() => client.get(recipePath(recipeId)), parseDetail),

    list: (params: RecipeListParams = {}) =>
      run(
        () => client.get(recipesPath, { params }),
        (data): RecipeListResult => {
          const parsed = listResponseSchema.parse(data)
          return { meta: parsed.meta, recipes: parsed.data }
        },
      ),

    remove: (recipeId: string) =>
      run(
        () => client.delete(recipePath(recipeId)),
        (data) => {
          statusSuccessSchema.parse(data)
        },
      ),

    setProducts: (recipeId: string, payload: SetRecipeProductsPayload) =>
      run(() => client.put(`${recipePath(recipeId)}/products`, payload), parseDetail),

    update: (recipeId: string, payload: UpdateRecipePayload) =>
      run(() => client.patch(recipePath(recipeId), payload), parseDetail),
  }
}

export const adminRecipeService = createAdminRecipeService(apiClient)
