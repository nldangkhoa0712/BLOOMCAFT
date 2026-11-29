import { Badge } from '@chakra-ui/react'

import type { DesignStatus } from '@/features/designer/types/design'
import { designStatusLabels } from '@/features/designer/utils/designHelpers'

const styles: Record<DesignStatus, { bg: string; borderColor: string; color: string }> = {
  CONFIRMED: { bg: 'accent.sage', borderColor: 'accent.sage', color: 'accent.onSage' },
  DRAFT: { bg: 'background.secondary', borderColor: 'border.default', color: 'text.body' },
  GENERATED: { bg: 'primary.soft', borderColor: 'primary.main', color: 'primary.onSoft' },
}

export function DesignStatusBadge({ status }: { status: DesignStatus }) {
  return (
    <Badge borderRadius="full" borderWidth="1px" px="2.5" py="0.5" {...styles[status]}>
      {designStatusLabels[status]}
    </Badge>
  )
}
