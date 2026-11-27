import { useBannersQuery } from '@/features/banners/hooks/useBannersQuery'
import { HeroCarousel } from '@/features/home/components/HeroCarousel'
import { StaticHero } from '@/features/home/components/StaticHero'

/** Banner đầu trang chủ: carousel từ API, rơi về hero tĩnh khi đang tải, lỗi hoặc chưa có banner. */
export function HeroBanner() {
  const query = useBannersQuery()
  const banners = query.data ?? []

  if (query.isPending || query.isError || banners.length === 0) return <StaticHero />

  return <HeroCarousel banners={banners} />
}
