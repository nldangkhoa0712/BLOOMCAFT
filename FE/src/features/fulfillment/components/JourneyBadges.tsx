import { Badge } from '@chakra-ui/react'

import type { JourneyStatus, StepStatus } from '@/features/fulfillment/types/journey'
import { journeyStatusLabels, stepStatusLabels } from '@/features/fulfillment/utils/journeyHelpers'

const journeyStyles: Record<JourneyStatus, { bg: string; borderColor: string; color: string }> = {
  CANCELLED: { bg: 'background.secondary', borderColor: 'border.default', color: 'text.muted' },
  COMPLETED: { bg: 'accent.sage', borderColor: 'accent.sage', color: 'accent.onSage' },
  IN_PROGRESS: { bg: 'primary.soft', borderColor: 'primary.main', color: 'primary.onSoft' },
  NOT_STARTED: { bg: 'background.secondary', borderColor: 'border.default', color: 'text.body' },
  QC_PENDING: { bg: 'accent.peach', borderColor: 'accent.peach', color: 'accent.onPeach' },
  READY: { bg: 'accent.sage', borderColor: 'accent.sage', color: 'accent.onSage' },
}

const stepStyles: Record<StepStatus, { bg: string; borderColor: string; color: string }> = {
  COMPLETED: { bg: 'accent.sage', borderColor: 'accent.sage', color: 'accent.onSage' },
  IN_PROGRESS: { bg: 'primary.soft', borderColor: 'primary.main', color: 'primary.onSoft' },
  PENDING: { bg: 'background.secondary', borderColor: 'border.default', color: 'text.muted' },
  REWORK_REQUIRED: { bg: 'accent.peach', borderColor: 'accent.peach', color: 'accent.onPeach' },
}

export function JourneyStatusBadge({ status }: { status: JourneyStatus }) {
  return (
    <Badge borderRadius="full" borderWidth="1px" px="2.5" py="0.5" {...journeyStyles[status]}>
      {journeyStatusLabels[status]}
    </Badge>
  )
}

export function StepStatusBadge({ status }: { status: StepStatus }) {
  return (
    <Badge borderRadius="full" borderWidth="1px" px="2.5" py="0.5" {...stepStyles[status]}>
      {stepStatusLabels[status]}
    </Badge>
  )
}
