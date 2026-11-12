/** Server calls for "Not needed", as React Query hooks. */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '../../api/client'
import type { FeedbackRequest, HiddenSuggestion } from '../../api/types'
import { listsKey } from '../lists/api'

export const hiddenKey = ['hidden-suggestions'] as const

/** What the person switched off (so the screen can offer "Turn back on"). */
export function useHiddenSuggestions() {
  return useQuery({
    queryKey: hiddenKey,
    queryFn: () => api.get<HiddenSuggestion[]>('/api/v1/suggestions/hidden'),
    retry: false,
  })
}

/** Send one answer. Everything that may have changed is refreshed afterwards:
 *  the suggestions always, and, when the answer was a purchase ("bought it
 *  elsewhere"), the lists and their items too. */
export function useAnswerSuggestion() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (request: FeedbackRequest) =>
      api.post<unknown>('/api/v1/suggestions/feedback', request),
    onSuccess: (_data, request) => {
      void queryClient.invalidateQueries({ queryKey: ['suggestions'] })
      void queryClient.invalidateQueries({ queryKey: hiddenKey })
      if (request.action === 'bought_elsewhere') {
        void queryClient.invalidateQueries({ queryKey: listsKey })
        void queryClient.invalidateQueries({ queryKey: ['list-items'] }) // every list's items
      }
    },
  })
}