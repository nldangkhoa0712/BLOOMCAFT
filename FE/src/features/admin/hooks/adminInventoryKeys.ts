import type { IngredientListParams, StockListParams } from '@/features/admin/types/adminInventory'

export const adminInventoryKeys = {
  all: ['admin', 'inventory'] as const,
  ingredient: (id: string) => [...adminInventoryKeys.all, 'ingredient', id] as const,
  ingredientLedger: (id: string, page: number) =>
    [...adminInventoryKeys.all, 'ingredient', id, 'ledger', page] as const,
  ingredients: (params: IngredientListParams) => [...adminInventoryKeys.all, 'ingredients', params] as const,
  stock: (productId: string) => [...adminInventoryKeys.all, 'stock', productId] as const,
  stockLedger: (productId: string, page: number) =>
    [...adminInventoryKeys.all, 'stock', productId, 'ledger', page] as const,
  stocks: (params: StockListParams) => [...adminInventoryKeys.all, 'stocks', params] as const,
}
