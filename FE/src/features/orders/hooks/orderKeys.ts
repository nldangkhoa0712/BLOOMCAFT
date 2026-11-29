export const orderKeys = {
  all: ['orders'] as const,
  detail: (orderId: string) => [...orderKeys.all, 'detail', orderId] as const,
  list: (page: number) => [...orderKeys.lists(), page] as const,
  lists: () => [...orderKeys.all, 'list'] as const,
  quote: () => [...orderKeys.all, 'quote'] as const,
}
