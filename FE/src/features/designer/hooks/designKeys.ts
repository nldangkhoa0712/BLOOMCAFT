export const designKeys = {
  all: ['designs'] as const,
  detail: (designId: string) => [...designKeys.all, 'detail', designId] as const,
  list: (page: number) => [...designKeys.lists(), page] as const,
  lists: () => [...designKeys.all, 'list'] as const,
}
