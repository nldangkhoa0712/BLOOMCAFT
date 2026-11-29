import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { adminRecipeService } from '@/features/admin/api/adminRecipeService'
import { adminRecipeKeys } from '@/features/admin/hooks/adminRecipeKeys'
import type {
  CreateRecipePayload,
  RecipeListParams,
  SetRecipeProductsPayload,
  UpdateRecipePayload,
} from '@/features/admin/types/adminRecipe'

export function useRecipeListQuery(params: RecipeListParams) {
  return useQuery({
    placeholderData: keepPreviousData,
    queryFn: () => adminRecipeService.list(params),
    queryKey: adminRecipeKeys.list(params),
  })
}

export function useRecipeQuery(recipeId: string | undefined) {
  return useQuery({
    enabled: Boolean(recipeId),
    queryFn: () => adminRecipeService.get(recipeId as string),
    queryKey: adminRecipeKeys.detail(recipeId ?? ''),
  })
}

function useInvalidateRecipes() {
  const queryClient = useQueryClient()
  return () => void queryClient.invalidateQueries({ queryKey: adminRecipeKeys.all })
}

export function useCreateRecipeMutation() {
  const invalidate = useInvalidateRecipes()

  return useMutation({
    mutationFn: (payload: CreateRecipePayload) => adminRecipeService.create(payload),
    onSettled: invalidate,
  })
}

export function useUpdateRecipeMutation(recipeId: string) {
  const invalidate = useInvalidateRecipes()

  return useMutation({
    mutationFn: (payload: UpdateRecipePayload) => adminRecipeService.update(recipeId, payload),
    onSettled: invalidate,
  })
}

export function useDeleteRecipeMutation(recipeId: string) {
  const invalidate = useInvalidateRecipes()

  return useMutation({
    mutationFn: () => adminRecipeService.remove(recipeId),
    onSettled: invalidate,
  })
}

export function useSetRecipeProductsMutation(recipeId: string) {
  const invalidate = useInvalidateRecipes()

  return useMutation({
    mutationFn: (payload: SetRecipeProductsPayload) => adminRecipeService.setProducts(recipeId, payload),
    onSettled: invalidate,
  })
}
