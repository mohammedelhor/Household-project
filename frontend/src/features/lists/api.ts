/** نداءات الخادم الخاصة بقوائم التسوق، كـ hooks من React Query. */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '../../api/client'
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
const itemsKey = (listId: number) => ['list-items', listId] as const

export function useListItems(listId: number) {
  return useQuery({
    queryKey: itemsKey(listId),
    queryFn: () =>
      api.get<ShoppingListItem[]>(`/api/v1/shopping-lists/${listId}/items`),
  })
}

/** علّم العنصر مشترى / مطلوباً من جديد. المشتريات هي ما تغذّي الاقتراحات. */
export function useSetItemStatus(listId: number) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (v: { itemId: number; status: 'needed' | 'purchased' }) =>
      api.patch<ShoppingListItem>(`/api/v1/shopping-list-items/${v.itemId}/status`, {
        status: v.status,
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: itemsKey(listId) }),
  })
}

export function useDeleteItem(listId: number) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (itemId: number) =>
      api.delete<void>(`/api/v1/shopping-list-items/${itemId}`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: itemsKey(listId) }),
  })
}

export function useAddItem(listId: number) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: { product_id: number; quantity: string; unit: string }) =>
      api.post<ShoppingListItem>(`/api/v1/shopping-lists/${listId}/items`, input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: itemsKey(listId) }),
  })
}