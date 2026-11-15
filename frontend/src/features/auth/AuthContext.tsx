/**
 * من سجّل الدخول، لكل التطبيق: يحفظ الـ token، يسأل /auth/me ويخزّن الجواب
 * (فيه الأسرة والدور)، ويعطي الشاشات login و register و logout.
 */
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import { api, getToken, setToken, setUnauthorizedHandler } from '../../api/client'
import type { CurrentUser, TokenResponse } from '../../api/types'

interface AuthValue {
  user: CurrentUser | null
  /** صحيح ما دمنا لا نعرف بعد إن كان الـ token المحفوظ ما زال صالحاً */
  loading: boolean
  /** true when we hold a token but could not ASK the server (network down or
 *  server error). The person is not signed out: they just need to retry. */
  connectionProblem: boolean
  /** ask the server "who am I?" again */
  retryConnection: () => void
  login: (email: string, password: string) => Promise<void>
  register: (email: string, password: string) => Promise<void>
  logout: () => void
}

const AuthContext = createContext<AuthValue | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient()
  const [token, setTokenState] = useState<string | null>(getToken())

  // الـ API قال 401: انسَ الـ token وامسح الذاكرة
  useEffect(() => {
    setUnauthorizedHandler(() => {
      setTokenState(null)
      queryClient.clear()
    })
    return () => setUnauthorizedHandler(null)
  }, [queryClient])

  const me = useQuery({
    queryKey: ['me', token],
    queryFn: () => api.get<CurrentUser>('/api/v1/auth/me'),
    enabled: token !== null, // بلا token لا أحد نبحث عنه
    retry: false,
  })
  const refetchMe = me.refetch

  const login = useCallback(
    async (email: string, password: string) => {
      const result = await api.post<TokenResponse>('/api/v1/auth/login', { email, password })
      setToken(result.access_token)
      queryClient.clear() // لا نعرض بيانات المستخدم السابق أبداً
      setTokenState(result.access_token)
    },
    [queryClient],
  )

  const register = useCallback(
    async (email: string, password: string) => {
      await api.post('/api/v1/auth/register', { email, password })
      await login(email, password) // ثم ندخله مباشرة
    },
    [login],
  )

  const logout = useCallback(() => {
    setToken(null)
    queryClient.clear()
    setTokenState(null)
  }, [queryClient])

  const value = useMemo<AuthValue>(
    () => ({
      user: token !== null ? (me.data ?? null) : null,
      loading: token !== null && me.isPending,
      // A 401 clears the token (see the handler above), so while a token is
      // still held, an error here can only be network / server trouble.
      connectionProblem: token !== null && me.isError,
      retryConnection: () => void refetchMe(),
      login,
      register,
      logout,
    }),
    [token, me.data, me.isPending, me.isError, refetchMe, login, register, logout],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
// oxlint-disable-next-line react/only-export-components
export function useAuth(): AuthValue {
  const value = useContext(AuthContext)
  if (value === null) throw new Error('useAuth must be used inside <AuthProvider>')
  return value
}