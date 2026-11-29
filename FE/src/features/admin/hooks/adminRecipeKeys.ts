import type { RecipeListParams } from '@/features/admin/types/adminRecipe'

export const adminRecipeKeys = {
  all: ['admin', 'recipes'] as const,
  detail: (recipeId: string) => [...adminRecipeKeys.all, 'detail', recipeId] as const,
  list: (params: RecipeListParams) => [...adminRecipeKeys.all, 'list', params] as const,
}
