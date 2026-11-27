import { Badge } from '@chakra-ui/react'

import type { ProductStatus } from '@/features/admin/types/admin'
import { productStatusLabels } from '@/features/admin/utils/adminHelpers'

const statusStyles: Record<ProductStatus, { bg: string; borderColor: string; color: string }> = {
  ACTIVE: { bg: 'accent.sage', borderColor: 'accent.sage', color: 'accent.onSage' },
  DRAFT: { bg: 'accent.peach', borderColor: 'accent.peach', color: 'accent.onPeach' },
  INACTIVE: { bg: 'background.secondary', borderColor: 'border.default', color: 'text.muted' },
}

export function StatusBadge({ status }: { status: ProductStatus }) {
  return (
    <Badge borderRadius="full" borderWidth="1px" px="2.5" py="0.5" {...statusStyles[status]}>
      {productStatusLabels[status]}
    </Badge>
  )
}

export function ActiveBadge({ active }: { active: boolean }) {
  return <StatusBadge status={active ? 'ACTIVE' : 'INACTIVE'} />
}
