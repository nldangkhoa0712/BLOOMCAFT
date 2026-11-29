import type { ProductStatus } from '@/features/admin/types/admin'
import type { IngredientType } from '@/features/admin/types/adminInventory'
import type { PaginationMeta } from '@/features/catalog/types/catalog'

/** `STANDARD`: admin tạo, sửa được. `AI_CUSTOM`: do AI sinh, chỉ để xem. */
export type RecipeSource = 'AI_CUSTOM' | 'STANDARD'

export interface RecipeListParams {
  limit?: number | undefined
  page?: number | undefined
  search?: string | undefined
  source?: RecipeSource | undefined
}

/** Tiền là chuỗi thập phân 2 chữ số (ví dụ `"182000.00"`). */
export interface RecipeSummary {
  createdAt: string
  id: string
  isFeasible: boolean
  itemCount: number
  laborCost: string
  materialCost: string
  name: string
  productCount: number
  recipeCode: string
  recipeSource: RecipeSource
  sellingPrice: string
}

export interface RecipeListResult {
  meta: PaginationMeta
  recipes: RecipeSummary[]
}

export interface RecipeItem {
  active: boolean
  availableQty: string
  code: string
  currentUnitCost: string
  /** Tồn khả dụng đủ cho số lượng yêu cầu của dòng này. */
  enough: boolean
  ingredientId: string
  ingredientType: IngredientType
  isSubstitution: boolean
  name: string
  /** Số lượng chuỗi thập phân 3 chữ số (ví dụ `"10.000"`). */
  quantity: string
  unit: string
  /** Đơn giá nguyên liệu tại thời điểm lưu công thức. */
  unitCostSnapshot: string
}

export interface RecipeProductLink {
  isDefault: boolean
  name: string
  productId: string
  sku: string
  status: ProductStatus
}

export interface RecipeDetail {
  createdAt: string
  /** Có thể làm ngay theo tồn kho hiện tại. */
  editable: boolean
  feasibleNow: boolean
  id: string
  /** Giá trị lưu lúc tạo hoặc sửa; không đổi khi tồn kho thay đổi. */
  isFeasible: boolean
  items: RecipeItem[]
  laborCost: string
  materialCost: string
  name: string
  products: RecipeProductLink[]
  recipeCode: string
  recipeSource: RecipeSource
  sellingPrice: string
}

export interface RecipeItemPayload {
  ingredientId: string
  isSubstitution: boolean
  quantity: number
}

export interface CreateRecipePayload {
  items: RecipeItemPayload[]
  laborCost: number
  name: string
  recipeCode: string
  sellingPrice: number
}

/** Mã công thức không đổi sau khi tạo. Gửi `items` thì thay toàn bộ nguyên liệu. */
export type UpdateRecipePayload = Partial<Omit<CreateRecipePayload, 'recipeCode'>>

export interface SetRecipeProductsPayload {
  products: Array<{ isDefault: boolean; productId: string }>
}
