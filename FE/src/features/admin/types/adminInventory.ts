import type { ProductStatus } from '@/features/admin/types/admin'
import type { PaginationMeta } from '@/features/catalog/types/catalog'

export type TransactionType = 'ADJUSTMENT' | 'IN' | 'OUT' | 'PRODUCTION' | 'WASTE'
export type IngredientType = 'ACCESSORY' | 'FLOWER' | 'WRAPPING'

// ---------- Tồn kho thành phẩm ----------

/** `IN`: còn hàng (tồn khả dụng > 0); `OUT`: hết hàng hoặc chưa có dòng tồn kho. */
export type StockFilter = 'IN' | 'OUT'

export interface StockListParams {
  limit?: number | undefined
  page?: number | undefined
  search?: string | undefined
  stock?: StockFilter | undefined
}

export interface StockItem {
  availableQty: number
  image: { altText: string | null; secureUrl: string } | null
  name: string
  onHandQty: number
  productId: string
  reservedQty: number
  sku: string
  slug: string
  status: ProductStatus
}

export interface StockListResult {
  items: StockItem[]
  meta: PaginationMeta
}

export interface StockLedgerEntry {
  createdAt: string
  createdByName: string | null
  id: string
  note: string | null
  orderNumber: string | null
  quantityDelta: number
  referenceType: string | null
  transactionType: TransactionType
}

export interface StockLedgerResult {
  entries: StockLedgerEntry[]
  meta: PaginationMeta
}

export interface ReceivePayload {
  note?: string | undefined
  quantity: number
}

export interface AdjustPayload {
  newOnHandQty: number
  note: string
}

// ---------- Nguyên liệu ----------

export interface IngredientListParams {
  limit?: number | undefined
  page?: number | undefined
  search?: string | undefined
  type?: IngredientType | undefined
}

/** Số lượng nguyên liệu là chuỗi thập phân 3 chữ số (ví dụ `"12.500"`), đơn giá là chuỗi 2 chữ số. */
export interface Ingredient {
  availableQty: string
  code: string
  color: string | null
  createdAt: string
  id: string
  ingredientType: IngredientType
  isActive: boolean
  name: string
  onHandQty: string
  reservedQty: string
  unit: string
  unitCost: string
  updatedAt: string
}

export interface IngredientListResult {
  items: Ingredient[]
  meta: PaginationMeta
}

export interface IngredientLedgerEntry {
  createdAt: string
  createdByName: string | null
  id: string
  note: string | null
  quantityDelta: string
  transactionType: TransactionType
  unitCostSnapshot: string | null
}

export interface IngredientLedgerResult {
  entries: IngredientLedgerEntry[]
  meta: PaginationMeta
}

export interface CreateIngredientPayload {
  code: string
  color: string | null
  ingredientType: IngredientType
  isActive: boolean
  name: string
  unit: string
  unitCost: number
}

/** Mã nguyên liệu không đổi sau khi tạo. */
export type UpdateIngredientPayload = Partial<Omit<CreateIngredientPayload, 'code'>>
