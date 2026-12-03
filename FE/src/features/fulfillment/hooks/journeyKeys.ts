import type { JourneyListParams } from '@/features/fulfillment/types/journey'
import type { JourneyScope } from '@/features/fulfillment/api/journeyService'

export const journeyKeys = {
  all: ['journeys'] as const,
  assignments: (journeyId: string) => [...journeyKeys.all, 'assignments', journeyId] as const,
  detail: (scope: JourneyScope, journeyId: string) => [...journeyKeys.all, scope, 'detail', journeyId] as const,
  florists: () => [...journeyKeys.all, 'florists'] as const,
  list: (scope: JourneyScope, params: JourneyListParams) => [...journeyKeys.lists(scope), params] as const,
  lists: (scope: JourneyScope) => [...journeyKeys.all, scope, 'list'] as const,
}
