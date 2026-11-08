/** نداءات الخادم الخاصة بالأسرة، كـ hooks من React Query. */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ApiError, api } from '../../api/client'
import type { Household } from '../../api/types'

const householdKey = ['household'] as const
const BASE = '/api/v1/households'

/** أسرتي، أو `null` إن لم أكن في أسرة (الـ API يرد 404 حينها:
 *  حالة طبيعية، فتتحول إلى null وليست خطأً). */
export function useMyHousehold() {
  return useQuery({
    queryKey: householdKey,
    queryFn: async (): Promise<Household | null> => {
      try {
        return await api.get<Household>(`${BASE}/me`)
      } catch (e) {
        if (e instanceof ApiError && e.status === 404) return null
        throw e
      }
    },
    retry: false,
  })
}

/** بعد أي تغيير في الأسرة يُحدَّث كل ما يعتمد عليها: الأسرة نفسها،
 *  "من أنا" (يحمل أسرتي ودوري)، قوائمي (قائمة الأسرة تظهر/تختفي)، والاقتراحات. */
function useRefreshAll() {
  const queryClient = useQueryClient()
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: householdKey }),
      queryClient.invalidateQueries({ queryKey: ['me'] }),
      queryClient.invalidateQueries({ queryKey: ['lists'] }),
      queryClient.invalidateQueries({ queryKey: ['suggestions'] }),
    ])
}

export function useCreateHousehold() {
  const refresh = useRefreshAll()
  return useMutation({
    mutationFn: (name: string) => api.post<Household>(BASE, { name }),
    onSuccess: refresh,
  })
}

/** دائماً "تم استلام الطلب": الـ API لا يكشف إن كان للبريد حساب
 *  (فلا يمكن استعمال هذا النموذج لمعرفة من هو مسجَّل). */
export function useAddMember(householdId: number) {
  const refresh = useRefreshAll()
  return useMutation({
    mutationFn: (email: string) =>
      api.post<{ detail: string }>(`${BASE}/${householdId}/members`, { email }),
    onSuccess: refresh,
  })
}

export function useRemoveMember(householdId: number) {
  const refresh = useRefreshAll()
  return useMutation({
    mutationFn: (userId: number) =>
      api.delete<void>(`${BASE}/${householdId}/members/${userId}`),
    onSuccess: refresh,
  })
}

export function useLeaveHousehold(householdId: number) {
  const refresh = useRefreshAll()
  return useMutation({
    mutationFn: () => api.delete<void>(`${BASE}/${householdId}/members/me`),
    onSuccess: refresh,
  })
}

export function useChangeRole(householdId: number) {
  const refresh = useRefreshAll()
  return useMutation({
    mutationFn: (v: { userId: number; role: 'admin' | 'member' }) =>
      api.patch<Household>(`${BASE}/${householdId}/members/${v.userId}`, { role: v.role }),
    onSuccess: refresh,
  })
}

export function useTransferOwnership(householdId: number) {
  const refresh = useRefreshAll()
  return useMutation({
    mutationFn: (userId: number) =>
      api.post<Household>(`${BASE}/${householdId}/transfer-ownership`, { user_id: userId }),
    onSuccess: refresh,
  })
}