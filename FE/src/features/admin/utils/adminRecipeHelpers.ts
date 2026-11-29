import type { RecipeListParams, RecipeSource } from '@/features/admin/types/adminRecipe'
import { parseQuantityInput } from '@/features/admin/utils/adminInventoryHelpers'

export const RECIPES_PAGE_SIZE = 20
export const MAX_RECIPE_ITEMS = 30

export const recipeSourceValues: RecipeSource[] = ['STANDARD', 'AI_CUSTOM']
export const recipeSourceLabels: Record<RecipeSource, string> = {
  AI_CUSTOM: 'Do AI tạo',
  STANDARD: 'Công thức chuẩn',
}

/** Đọc bộ lọc từ URL; giá trị sai bị bỏ qua. */
export function readRecipeParams(searchParams: URLSearchParams): RecipeListParams {
  const page = Number(searchParams.get('page'))
  const source = searchParams.get('source') as RecipeSource | null

  return {
    limit: RECIPES_PAGE_SIZE,
    page: Number.isInteger(page) && page > 0 ? page : 1,
    search: searchParams.get('search')?.trim() || undefined,
    source: source && recipeSourceValues.includes(source) ? source : undefined,
  }
}

const toMinor = (value: string): number => Math.round(Number(value) * 100)

export interface CostLine {
  /** Đơn giá hiện tại của nguyên liệu (chuỗi thập phân). */
  unitCost: string | undefined
  /** Số lượng người dùng đang nhập. */
  quantity: string
}

/**
 * Chi phí nguyên liệu ước tính để hiển thị khi đang soạn công thức (VND, số nguyên đơn vị đồng).
 * Cùng cách làm tròn từng dòng như server; server vẫn là nơi tính chính thức khi lưu.
 */
export function estimateMaterialCost(lines: CostLine[]): number {
  let totalMinor = 0

  for (const line of lines) {
    const quantity = parseQuantityInput(line.quantity, true)
    if (quantity === null || line.unitCost === undefined) continue
    totalMinor += Math.round((Math.round(quantity * 1000) * toMinor(line.unitCost)) / 1000)
  }

  return totalMinor / 100
}

/** Lợi nhuận gộp dự kiến = giá bán trừ chi phí nguyên liệu và công; `null` khi dữ liệu chưa hợp lệ. */
export function estimateMargin(options: { labor: number | null; material: number; selling: number | null }): number | null {
  if (options.labor === null || options.selling === null) return null
  return Math.round((options.selling - options.material - options.labor) * 100) / 100
}
