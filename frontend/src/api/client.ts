/**
 * المكان الوحيد الذي يكلّم الخادم. كل الشاشات تستعمل api.get/post/...
 * فيُعامَل العنوان ورأس Authorization والـ 401 بنفس الطريقة دائماً.
 */
const BASE_URL: string = import.meta.env.VITE_API_URL ?? 'http://localhost:8001'

// ---- تخزين الـ token ----
// sessionStorage: يختفي بإغلاق التبويب، ولا يوضع في عنوان أو سجل.
// كل وصول داخل try/catch لأن المتصفح قد يمنع التخزين؛ حينها نبقيه في الذاكرة.
const TOKEN_KEY = 'hi_token'
let memoryToken: string | null = null

export function getToken(): string | null {
  try {
    return sessionStorage.getItem(TOKEN_KEY) ?? memoryToken
  } catch {
    return memoryToken
  }
}

export function setToken(token: string | null): void {
  memoryToken = token
  try {
    if (token === null) sessionStorage.removeItem(TOKEN_KEY)
    else sessionStorage.setItem(TOKEN_KEY, token)
  } catch {
    // التخزين غير متاح: النسخة في الذاكرة تكفي لهذا التبويب
  }
}

// ---- الأخطاء ----
export class ApiError extends Error {
  // حقول عادية وليس "parameter properties" لأن erasableSyntaxOnly تمنعها
  status: number

  constructor(status: number, message: string) {
    super(message)
    this.name = 'ApiError'
    this.status = status
  }
}

// الـ API يرد {"detail": "نص"} أو، عند 422، {"detail": [{"msg": "..."}]}
function messageFromDetail(detail: unknown, fallback: string): string {
  if (typeof detail === 'string') return detail
  if (Array.isArray(detail)) {
    const parts = detail
      .map((item) => (item && typeof item.msg === 'string' ? item.msg : null))
      .filter((m): m is string => m !== null)
    if (parts.length > 0) return parts.join(' ')
  }
  return fallback
}

// ---- معالجة 401 ----
// طبقة الدخول تسجّل هنا دالة ("انسَ المستخدم"). العميل لا يعرف React.
let onUnauthorized: (() => void) | null = null

export function setUnauthorizedHandler(handler: (() => void) | null): void {
  onUnauthorized = handler
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const headers: Record<string, string> = {}
  if (body !== undefined) headers['Content-Type'] = 'application/json'

  const token = getToken()
  if (token) headers['Authorization'] = `Bearer ${token}`

  let response: Response
  try {
    response = await fetch(`${BASE_URL}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  } catch {
    // لا رد إطلاقاً: الخادم متوقف أو بلا اتصال أو حجبه CORS
    throw new ApiError(0, 'Cannot reach the server. Check your connection.')
  }

  // 401 مع token = الجلسة انتهت. (كلمة مرور خاطئة عند الدخول لا token معها.)
  if (response.status === 401 && token) {
    setToken(null)
    onUnauthorized?.()
  }

  if (response.status === 204) return undefined as T

  let data: unknown = null
  try {
    data = await response.json()
  } catch {
    // جسم فارغ أو غير JSON
  }

  if (!response.ok) {
    const detail = (data as { detail?: unknown } | null)?.detail
    throw new ApiError(
      response.status,
      messageFromDetail(detail, `Request failed (${response.status}).`),
    )
  }
  return data as T
}

export const api = {
  get: <T>(path: string) => request<T>('GET', path),
  post: <T>(path: string, body?: unknown) => request<T>('POST', path, body),
  patch: <T>(path: string, body?: unknown) => request<T>('PATCH', path, body),
  delete: <T>(path: string) => request<T>('DELETE', path),
}