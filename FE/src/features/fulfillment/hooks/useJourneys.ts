import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { useAppSelector } from '@/app/store/hooks'
import {
  adminJourneyService,
  floristJourneyService,
  type JourneyScope,
  type JourneyService,
} from '@/features/fulfillment/api/journeyService'
import { journeyKeys } from '@/features/fulfillment/hooks/journeyKeys'
import type {
  AddPhotoPayload,
  AssignPayload,
  JourneyDetail,
  JourneyListParams,
  QcPayload,
  StepCode,
} from '@/features/fulfillment/types/journey'
import { orderKeys } from '@/features/orders/hooks/orderKeys'

const services: Record<JourneyScope, JourneyService> = { admin: adminJourneyService, florist: floristJourneyService }

function useAuthenticated(): boolean {
  return useAppSelector((state) => state.auth.status === 'authenticated')
}

export function useJourneysQuery(scope: JourneyScope, params: JourneyListParams) {
  const authenticated = useAuthenticated()

  return useQuery({
    enabled: authenticated,
    placeholderData: keepPreviousData,
    queryFn: () => services[scope].list(params),
    queryKey: journeyKeys.list(scope, params),
    staleTime: 10_000,
  })
}

export function useJourneyQuery(scope: JourneyScope, journeyId: string) {
  const authenticated = useAuthenticated()

  return useQuery({
    enabled: authenticated,
    queryFn: () => services[scope].get(journeyId),
    queryKey: journeyKeys.detail(scope, journeyId),
    staleTime: 5_000,
  })
}

/** Lịch sử phân công của một hành trình (chỉ admin). */
export function useAssignmentsQuery(journeyId: string) {
  const authenticated = useAuthenticated()

  return useQuery({
    enabled: authenticated,
    queryFn: () => adminJourneyService.assignments(journeyId),
    queryKey: journeyKeys.assignments(journeyId),
    staleTime: 5_000,
  })
}

export function useFloristsQuery() {
  const authenticated = useAuthenticated()

  return useQuery({
    enabled: authenticated,
    queryFn: () => adminJourneyService.florists(),
    queryKey: journeyKeys.florists(),
    staleTime: 10_000,
  })
}

/** Sau mỗi thay đổi: ghi hành trình mới vào cache, làm mới danh sách, số việc của florist và đơn hàng của khách. */
function useAfterChange(scope: JourneyScope, journeyId: string) {
  const queryClient = useQueryClient()

  return (journey: JourneyDetail) => {
    queryClient.setQueryData(journeyKeys.detail(scope, journeyId), journey)
    void queryClient.invalidateQueries({ queryKey: journeyKeys.lists(scope) })
    void queryClient.invalidateQueries({ queryKey: journeyKeys.florists() })
    void queryClient.invalidateQueries({ queryKey: journeyKeys.assignments(journeyId) })
    void queryClient.invalidateQueries({ queryKey: orderKeys.detail(journey.orderId) })
  }
}

export function useStepMutation(scope: JourneyScope, journeyId: string) {
  const afterChange = useAfterChange(scope, journeyId)
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: (input: { kind: 'complete' | 'start'; note?: string; step: StepCode }) =>
      input.kind === 'start'
        ? services[scope].startStep(journeyId, input.step, input.note)
        : services[scope].completeStep(journeyId, input.step, input.note),
    // Trạng thái đã đổi ở nơi khác (hành động không còn hợp lệ): tải lại để nút bấm đúng.
    onError: () => void queryClient.invalidateQueries({ queryKey: journeyKeys.detail(scope, journeyId) }),
    onSuccess: afterChange,
  })
}

export function useReviewMutation(journeyId: string) {
  const afterChange = useAfterChange('admin', journeyId)
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: (payload: QcPayload) => adminJourneyService.review(journeyId, payload),
    onError: () => void queryClient.invalidateQueries({ queryKey: journeyKeys.detail('admin', journeyId) }),
    onSuccess: afterChange,
  })
}

export function useAssignMutation(journeyId: string) {
  const afterChange = useAfterChange('admin', journeyId)

  return useMutation({
    mutationFn: (payload: AssignPayload | null) =>
      payload ? adminJourneyService.assign(journeyId, payload) : adminJourneyService.unassign(journeyId),
    onSuccess: afterChange,
  })
}

export function useDeletePhotoMutation(scope: JourneyScope, journeyId: string) {
  const afterChange = useAfterChange(scope, journeyId)
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: (photoId: string) => services[scope].deletePhoto(journeyId, photoId),
    onError: () => void queryClient.invalidateQueries({ queryKey: journeyKeys.detail(scope, journeyId) }),
    onSuccess: afterChange,
  })
}

export function useSetPhotoPublicMutation(scope: JourneyScope, journeyId: string) {
  const afterChange = useAfterChange(scope, journeyId)
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: (input: { isPublic: boolean; photoId: string }) =>
      services[scope].setPhotoPublic(journeyId, input.photoId, input.isPublic),
    onError: () => void queryClient.invalidateQueries({ queryKey: journeyKeys.detail(scope, journeyId) }),
    onSuccess: afterChange,
  })
}

export function useAddPhotoMutation(scope: JourneyScope, journeyId: string) {
  const afterChange = useAfterChange(scope, journeyId)

  return useMutation({
    mutationFn: (input: { payload: AddPhotoPayload; step: StepCode }) =>
      services[scope].addPhoto(journeyId, input.step, input.payload),
    onSuccess: afterChange,
  })
}
