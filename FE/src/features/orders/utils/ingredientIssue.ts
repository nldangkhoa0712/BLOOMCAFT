import type { IngredientIssue } from '@/features/orders/types/order'

/** Nguyên liệu của bó hoa thiết kế bằng AI không đủ để làm: ngừng sử dụng hoặc tồn khả dụng nhỏ hơn số cần. */
export function ingredientIssueText(issue: IngredientIssue): string {
  if (issue.status === 'UNAVAILABLE') return `${issue.name}: không còn được sử dụng`
  return `${issue.name}: cần ${issue.requiredQuantity} ${issue.unit}, hiện chỉ còn ${issue.availableQuantity}`
}
