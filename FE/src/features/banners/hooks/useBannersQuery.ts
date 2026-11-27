import { queryOptions, useQuery } from '@tanstack/react-query'

import { bannerService } from '@/features/banners/api/bannerService'
import { bannerKeys } from '@/features/banners/hooks/bannerKeys'

export const bannersQueryOptions = () =>
  queryOptions({
    queryFn: () => bannerService.listBanners(),
    queryKey: bannerKeys.list(),
    staleTime: 5 * 60_000,
  })

export function useBannersQuery() {
  return useQuery(bannersQueryOptions())
}
