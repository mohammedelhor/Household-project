/** تسجيل الدخول / إنشاء حساب: أول شاشة في التصميم. */
import { useState, type FormEvent } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import { ApiError } from '../api/client'
import { useAuth } from '../features/auth/AuthContext'

export default function LoginPage() {
  const { user, login, register } = useAuth()
  const navigate = useNavigate()

  const [mode, setMode] = useState<'login' | 'register'>('login')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  // مسجّل أصلاً (مثلاً بعد تحديث الصفحة): اذهب للتطبيق
  if (user !== null) return <Navigate to="/" replace />

  async function onSubmit(event: FormEvent) {
    event.preventDefault() // امنع إعادة تحميل الصفحة
    setError(null)
    setBusy(true)
    try {
      if (mode === 'login') await login(email.trim(), password)
      else await register(email.trim(), password)
      navigate('/', { replace: true })
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Something went wrong.')
    } finally {
      setBusy(false)
    }
  }

  const isLogin = mode === 'login'

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center gap-8 px-6">
      <header className="flex flex-col gap-3">
        <div
          aria-hidden="true"
          className="flex h-13 w-13 items-center justify-center rounded-2xl bg-brand text-white"
        >
          <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" />
          </svg>
        </div>
        <h1 className="text-3xl font-bold leading-tight tracking-tight">
          Know what your home needs, before it runs out.
        </h1>
        <p className="text-[15px] leading-relaxed text-muted">
          Shared lists for your household, with gentle estimates of when to buy next.
        </p>
      </header>

      <form onSubmit={onSubmit} className="flex flex-col gap-4">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="email" className="text-sm font-medium">Email</label>
          <input
            id="email"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="h-12 rounded-xl border border-field bg-card px-3.5 text-base"
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor="password" className="text-sm font-medium">Password</label>
          <input
            id="password"
            type="password"
            autoComplete={isLogin ? 'current-password' : 'new-password'}
            required
            minLength={isLogin ? 1 : 12}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="h-12 rounded-xl border border-field bg-card px-3.5 text-base"
          />
          {!isLogin && <span className="text-[13px] text-muted">At least 12 characters.</span>}
        </div>

        {error !== null && (
          <div role="alert" className="rounded-lg bg-danger-soft px-3 py-2.5 text-sm text-danger">
            {error}
          </div>
        )}

        <button
          type="submit"
          disabled={busy}
          className="h-13 rounded-2xl bg-brand text-base font-semibold text-white disabled:opacity-60"
        >
          {busy ? 'Please wait…' : isLogin ? 'Sign in' : 'Create account'}
        </button>
      </form>

      <p className="text-center text-[15px] text-muted">
        {isLogin ? 'New here? ' : 'Already have an account? '}
        <button
          type="button"
          onClick={() => {
            setMode(isLogin ? 'register' : 'login')
            setError(null)
          }}
          className="min-h-11 font-semibold text-brand underline"
        >
          {isLogin ? 'Create an account' : 'Sign in'}
        </button>
      </p>
    </main>
  )
}