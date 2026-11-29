import type {
  IngredientListParams,
  IngredientType,
  StockFilter,
  StockListParams,
  TransactionType,
} from '@/features/admin/types/adminInventory'

export const INVENTORY_PAGE_SIZE = 20

export const stockFilterValues: StockFilter[] = ['IN', 'OUT']
export const stockFilterLabels: Record<StockFilter, string> = {
  IN: 'Còn hàng',
  OUT: 'Hết hàng',
}

export const ingredientTypeValues: IngredientType[] = ['FLOWER', 'WRAPPING', 'ACCESSORY']
export const ingredientTypeLabels: Record<IngredientType, string> = {
  ACCESSORY: 'Phụ kiện',
  FLOWER: 'Hoa',
  WRAPPING: 'Giấy gói',
}

export const transactionTypeLabels: Record<TransactionType, string> = {
  ADJUSTMENT: 'Kiểm kê',
  IN: 'Nhập kho',
  OUT: 'Xuất kho',
  PRODUCTION: 'Sản xuất',
  WASTE: 'Hao hụt',
}

function readPage(searchParams: URLSearchParams): number {
  const page = Number(searchParams.get('page'))
  return Number.isInteger(page) && page > 0 ? page : 1
}

/** Đọc bộ lọc tồn kho thành phẩm từ URL; giá trị sai bị bỏ qua. */
export function readStockParams(searchParams: URLSearchParams): StockListParams {
  const stock = searchParams.get('stock') as StockFilter | null

  return {
    limit: INVENTORY_PAGE_SIZE,
    page: readPage(searchParams),
    search: searchParams.get('search')?.trim() || undefined,
    stock: stock && stockFilterValues.includes(stock) ? stock : undefined,
  }
}

export function readIngredientParams(searchParams: URLSearchParams): IngredientListParams {
  const type = searchParams.get('type') as IngredientType | null

  return {
    limit: INVENTORY_PAGE_SIZE,
    page: readPage(searchParams),
    search: searchParams.get('search')?.trim() || undefined,
    type: type && ingredientTypeValues.includes(type) ? type : undefined,
  }
}

/**
 * Đọc số lượng người dùng gõ. Chấp nhận dấu phẩy thập phân kiểu Việt Nam ("2,5").
 * Số nguyên cho thành phẩm; nguyên liệu cho tối đa 3 chữ số thập phân. Trả `null` nếu không hợp lệ.
 */
export function parseQuantityInput(value: string, decimal: boolean): number | null {
  const normalized = value.trim().replace(',', '.')
  const pattern = decimal ? /^\d+(\.\d{1,3})?$/ : /^\d+$/
  if (!pattern.test(normalized)) return null

  const parsed = Number(normalized)
  return Number.isFinite(parsed) ? parsed : null
}

/** Số lượng nguyên liệu hiển thị gọn: bỏ số 0 thừa ở cuối phần thập phân (`"12.500"` thành `12,5`). */
export function formatQuantity(value: string | number): string {
  const parsed = Number(value)
  if (!Number.isFinite(parsed)) return String(value)
  return new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 3 }).format(parsed)
}

/** Phần chênh lệch có dấu rõ ràng cho sổ giao dịch: `+5`, `-2`. */
export function formatSignedQuantity(value: string | number): string {
  const parsed = Number(value)
  if (!Number.isFinite(parsed)) return String(value)
  const text = formatQuantity(Math.abs(parsed))
  if (parsed > 0) return `+${text}`
  if (parsed < 0) return `-${text}`
  return text
}
