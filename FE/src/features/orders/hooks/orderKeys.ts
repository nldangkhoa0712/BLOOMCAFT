export const orderKeys = {
  all: ['orders'] as const,
  designQuote: (designId: string, versionId: string) => [...orderKeys.all, 'design-quote', designId, versionId] as const,
  detail: (orderId: string) => [...orderKeys.all, 'detail', orderId] as const,
  list: (page: number) => [...orderKeys.lists(), page] as const,
  lists: () => [...orderKeys.all, 'list'] as const,
  quote: () => [...orderKeys.all, 'quote'] as const,
}
