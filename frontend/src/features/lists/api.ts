/** نداءات الخادم الخاصة بقوائم التسوق، كـ hooks من React Query. */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api, ApiError } from '../../api/client'
import { withLang } from '../../api/lang'
import { useLocale } from '../../i18n/LocaleProvider'
import type { Locale } from '../../i18n/locale'
import { appendItem, withStatus } from './optimistic'
import type {
  ShoppingListItem,
  ShoppingListRead,
  ShoppingListSummary,
} from '../../api/types'

export const listsKey = ['lists'] as const

/** القوائم التي يستطيع المستخدم فتحها (الشخصية + قائمة الأسرة). */
export function useLists() {
  return useQuery({
    queryKey: listsKey,
    queryFn: () => api.get<ShoppingListSummary[]>('/api/v1/shopping-lists'),
  })
}

/** أنشئ القائمة الشخصية ثم حدّث "قوائمي". */
export function useCreatePersonalList() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (name: string) =>
      api.post<ShoppingListRead>('/api/v1/shopping-lists', { name }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: listsKey }),
  })
}

// ---------------------------------------------------------------------------
// عناصر قائمة واحدة
// ---------------------------------------------------------------------------
// The cache holds the items WITH their names in one language, so the language is
// part of the key. Two keys: the exact one (read/write the cached data) and the
// prefix (refresh or cancel every language of this list at once).
const itemsKey = (listId: number, locale: Locale) => ['list-items', listId, locale] as const
const itemsPrefix = (listId: number) => ['list-items', listId] as const

export function useListItems(listId: number) {
  const { locale } = useLocale()
  return useQuery({
    queryKey: itemsKey(listId, locale),
    queryFn: () =>
      api.get<ShoppingListItem[]>(withLang(`/api/v1/shopping-lists/${listId}/items`, locale)),
  })
}

/** علّم العنصر مشترى / مطلوباً من جديد. المشتريات هي ما تغذّي الاقتراحات. */
export function useSetItemStatus(listId: number) {
  const queryClient = useQueryClient()
  const { locale } = useLocale()
    return useMutation({
    // ONE AT A TIME per list. Taps are answered on screen at once (onMutate runs
    // immediately), but the requests to the server wait in line and are sent in
    // the order of the taps. Without this, "purchased" then a quick "undo" were
    // sent together and the server could handle them in the opposite order,
    // leaving the item in a state the person never chose. The same queue also
    // keeps the order when taps were made offline and are sent on reconnect.
    scope: { id: `list-${listId}-item-status` },
    mutationFn: (v: { itemId: number; status: 'needed' | 'purchased' }) =>
      api.patch<ShoppingListItem>(`/api/v1/shopping-list-items/${v.itemId}/status`, {
        status: v.status,
      }),
  // OPTIMISTIC: change the screen first, ask the server after. Each server
  // call costs several database round trips, and waiting for them made every
  // tap feel slow. If the server refuses, the list is put back (onError).
  onMutate: async (v) => {
    // stop a refresh that is in flight from overwriting our change with old data
    await queryClient.cancelQueries({ queryKey: itemsPrefix(listId) })
    const previous = queryClient.getQueryData<ShoppingListItem[]>(itemsKey(listId, locale))
    if (previous) queryClient.setQueryData(itemsKey(listId, locale), withStatus(previous, v.itemId, v.status))
    return { previous }
  },
  onError: (_error, _v, context) => {
    if (context?.previous) queryClient.setQueryData(itemsKey(listId, locale), context.previous)
  },
  // Re-read the truth afterwards. `void`: do NOT make the mutation wait for
  // this refresh (returning the promise did exactly that and doubled the delay).
  onSettled: () => {
    void queryClient.invalidateQueries({ queryKey: itemsPrefix(listId) })
  },
  })
}

export function useDeleteItem(listId: number) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (itemId: number) => {
      try {
        await api.delete<void>(`/api/v1/shopping-list-items/${itemId}`)
      } catch (e) {
        // 404 = the item is already gone (a repeated or late request). That is
        // exactly what the person asked for, so it is a success, not an error.
        if (!(e instanceof ApiError && e.status === 404)) throw e
      }
    },
      // api.delete<void>(`/api/v1/shopping-list-items/${itemId}`),
  // `void`: refresh in the background, never make the mutation wait for it
  onSuccess: () => {
    void queryClient.invalidateQueries({ queryKey: itemsPrefix(listId) })
  },
  })
}

export function useAddItem(listId: number) {
  const queryClient = useQueryClient()
  const { locale } = useLocale()
  return useMutation({
    mutationFn: (input: { product_id: number; quantity: string; unit: string }) =>
      api.post<ShoppingListItem>(withLang(`/api/v1/shopping-lists/${listId}/items`, locale), input),
  onSuccess: (created) => {
    // The server already returned the new item: put it in the list we hold, so
    // the list screen shows it at once instead of waiting for a second read.
    queryClient.setQueryData<ShoppingListItem[]>(itemsKey(listId, locale), (old) =>
      old ? appendItem(old, created) : old,
    )
    // ...and still verify in the background (not awaited: that wait is what
    // kept the "Adding..." button on screen for a whole extra round of requests).
    void queryClient.invalidateQueries({ queryKey: itemsPrefix(listId) })
  },
  })
}