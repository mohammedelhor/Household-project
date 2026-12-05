import { useQuery } from '@tanstack/react-query'
import { api } from '../../api/client'
import { withLang } from '../../api/lang'
import { useLocale } from '../../i18n/LocaleProvider'
import type { SuggestionsResponse } from '../../api/types'

/** GET /suggestions. يرد 503 حتى يوجد أول ملف اقتراحات:
 *  الشاشات تعتبره "غير متاح بعد" وليس عطلاً. */
export function useSuggestions() {
  const { locale } = useLocale()
  return useQuery({
    // the language is in the key: switching it fetches the names in the new one.
    // Invalidations by ['suggestions'] still match (prefix).
    queryKey: ['suggestions', locale],
    queryFn: () => api.get<SuggestionsResponse>(withLang('/api/v1/suggestions', locale)),
    retry: false,
  })
}