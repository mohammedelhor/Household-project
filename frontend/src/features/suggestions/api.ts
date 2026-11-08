import { useQuery } from '@tanstack/react-query'
import { api } from '../../api/client'
import type { SuggestionsResponse } from '../../api/types'

/** GET /suggestions. يرد 503 حتى يوجد أول ملف اقتراحات:
 *  الشاشات تعتبره "غير متاح بعد" وليس عطلاً. */
export function useSuggestions() {
  return useQuery({
    queryKey: ['suggestions'],
    queryFn: () => api.get<SuggestionsResponse>('/api/v1/suggestions'),
    retry: false,
  })
}