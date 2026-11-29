import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { adminIngredientService } from '@/features/admin/api/adminIngredientService'
import { adminStockService } from '@/features/admin/api/adminStockService'
import { adminInventoryKeys } from '@/features/admin/hooks/adminInventoryKeys'
import type {
  AdjustPayload,
  CreateIngredientPayload,
  IngredientListParams,
  ReceivePayload,
  StockListParams,
  UpdateIngredientPayload,
} from '@/features/admin/types/adminInventory'
import { cartKeys } from '@/features/cart/hooks/cartKeys'
import { catalogKeys } from '@/features/catalog/hooks/catalogKeys'

// ---------- Tồn kho thành phẩm ----------

export function useStockListQuery(params: StockListParams) {
  return useQuery({
    placeholderData: keepPreviousData,
    queryFn: () => adminStockService.list(params),
    queryKey: adminInventoryKeys.stocks(params),
  })
}

export function useStockQuery(productId: string) {
  return useQuery({
    enabled: productId !== '',
    queryFn: () => adminStockService.get(productId),
    queryKey: adminInventoryKeys.stock(productId),
  })
}

export function useStockLedgerQuery(productId: string, page: number) {
  return useQuery({
    enabled: productId !== '',
    placeholderData: keepPreviousData,
    queryFn: () => adminStockService.ledger(productId, page),
    queryKey: adminInventoryKeys.stockLedger(productId, page),
  })
}

/** Tồn thành phẩm đổi thì số liệu ở cửa hàng (catalog, giỏ hàng) cũng đổi theo. */
function useInvalidateStock() {
  const queryClient = useQueryClient()

  return () => {
    void queryClient.invalidateQueries({ queryKey: adminInventoryKeys.all })
    void queryClient.invalidateQueries({ queryKey: catalogKeys.all })
    void queryClient.invalidateQueries({ queryKey: cartKeys.all })
  }
}

export function useReceiveStockMutation() {
  const invalidate = useInvalidateStock()

  return useMutation({
    mutationFn: ({ payload, productId }: { payload: ReceivePayload; productId: string }) =>
      adminStockService.receive(productId, payload),
    onSettled: invalidate,
  })
}

export function useAdjustStockMutation() {
  const invalidate = useInvalidateStock()

  return useMutation({
    mutationFn: ({ payload, productId }: { payload: AdjustPayload; productId: string }) =>
      adminStockService.adjust(productId, payload),
    onSettled: invalidate,
  })
}

// ---------- Nguyên liệu ----------

export function useIngredientListQuery(params: IngredientListParams) {
  return useQuery({
    placeholderData: keepPreviousData,
    queryFn: () => adminIngredientService.list(params),
    queryKey: adminInventoryKeys.ingredients(params),
  })
}

export function useIngredientQuery(ingredientId: string) {
  return useQuery({
    enabled: ingredientId !== '',
    queryFn: () => adminIngredientService.get(ingredientId),
    queryKey: adminInventoryKeys.ingredient(ingredientId),
  })
}

export function useIngredientLedgerQuery(ingredientId: string, page: number) {
  return useQuery({
    enabled: ingredientId !== '',
    placeholderData: keepPreviousData,
    queryFn: () => adminIngredientService.ledger(ingredientId, page),
    queryKey: adminInventoryKeys.ingredientLedger(ingredientId, page),
  })
}

function useInvalidateInventory() {
  const queryClient = useQueryClient()
  return () => void queryClient.invalidateQueries({ queryKey: adminInventoryKeys.all })
}

export function useCreateIngredientMutation() {
  const invalidate = useInvalidateInventory()

  return useMutation({
    mutationFn: (payload: CreateIngredientPayload) => adminIngredientService.create(payload),
    onSettled: invalidate,
  })
}

export function useUpdateIngredientMutation() {
  const invalidate = useInvalidateInventory()

  return useMutation({
    mutationFn: ({ ingredientId, payload }: { ingredientId: string; payload: UpdateIngredientPayload }) =>
      adminIngredientService.update(ingredientId, payload),
    onSettled: invalidate,
  })
}

export function useReceiveIngredientMutation() {
  const invalidate = useInvalidateInventory()

  return useMutation({
    mutationFn: ({ ingredientId, payload }: { ingredientId: string; payload: ReceivePayload }) =>
      adminIngredientService.receive(ingredientId, payload),
    onSettled: invalidate,
  })
}

export function useAdjustIngredientMutation() {
  const invalidate = useInvalidateInventory()

  return useMutation({
    mutationFn: ({ ingredientId, payload }: { ingredientId: string; payload: AdjustPayload }) =>
      adminIngredientService.adjust(ingredientId, payload),
    onSettled: invalidate,
  })
}
