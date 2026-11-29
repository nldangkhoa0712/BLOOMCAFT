import type { DesignVersionItem } from '@/features/designer/types/design'
import { colorFillClass } from '@/features/designer/utils/designHelpers'

/** Vị trí cố định của 7 bông hoa; màu lấy theo các nguyên liệu hoa của phương án, lặp lại nếu ít hơn. */
const blooms = [
  { cx: 60, cy: 38, r: 15 },
  { cx: 38, cy: 52, r: 13 },
  { cx: 82, cy: 52, r: 13 },
  { cx: 49, cy: 70, r: 12 },
  { cx: 71, cy: 70, r: 12 },
  { cx: 27, cy: 74, r: 9 },
  { cx: 93, cy: 74, r: 9 },
]

/** Hình minh họa tĩnh theo tông màu nguyên liệu. Chỉ dùng token của design system, không phải ảnh thật. */
export function BouquetIllustration({ items }: { items: readonly DesignVersionItem[] }) {
  const flowerFills = items
    .filter((item) => item.ingredientType === 'FLOWER')
    .map((item) => colorFillClass(item.color))
  const fills = flowerFills.length > 0 ? flowerFills : ['fill-primary-soft']

  return (
    <svg aria-hidden className="h-full w-full" focusable="false" role="presentation" viewBox="0 0 120 120">
      <path className="fill-accent-sage" d="M60 118 L22 84 Q60 96 98 84 Z" />
      <path className="fill-accent-lavender stroke-border-default" d="M60 118 L30 88 Q60 98 90 88 Z" strokeWidth="1" />
      {blooms.map((bloom, index) => (
        <g key={`${bloom.cx}-${bloom.cy}`}>
          <circle
            className={`${fills[index % fills.length]} stroke-primary-main`}
            cx={bloom.cx}
            cy={bloom.cy}
            r={bloom.r}
            strokeWidth="1"
          />
          <circle className="fill-accent-peach" cx={bloom.cx} cy={bloom.cy} r={bloom.r / 4} />
        </g>
      ))}
    </svg>
  )
}
