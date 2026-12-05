/** Sign in / create account: the first screen of the mockups. */
import { useState, type FormEvent } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import { ApiError } from '../api/client'
// a small "English" / "العربية" button: this screen has no Settings tab
import LanguageLink from '../components/LanguageLink'
import PasswordInput from '../components/PasswordInput'
import { useAuth } from '../features/auth/AuthContext'
import { errorText } from '../i18n/errors'
import { useLocale } from '../i18n/LocaleProvider'

export default function LoginPage() {
  const { user, login, register } = useAuth()
  const { t, locale } = useLocale()
  const navigate = useNavigate()

  const [mode, setMode] = useState<'login' | 'register'>('login')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  // Already signed in (for example after a refresh): go to the app.
  if (user !== null) return <Navigate to="/" replace />

  async function onSubmit(event: FormEvent) {
    event.preventDefault() // stop the browser's own form submit/reload
    setError(null)
    setBusy(true)
    try {
      if (mode === 'login') await login(email.trim(), password)
      else await register(email.trim(), password)
      navigate('/', { replace: true })
    } catch (e) {
      // Wrong password on the login form is its own, clearer sentence in Arabic.
      // Otherwise English keeps the server's text; Arabic is chosen by status.
      setError(
        mode === 'login' && locale === 'ar' && e instanceof ApiError && e.status === 401
          ? t.errors.wrongLogin
          : errorText(e, t, locale),
      )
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
          {t.login.heroTitle}
        </h1>
        <p className="text-[15px] leading-relaxed text-muted">
          {t.login.heroText}
        </p>
      </header>

      <form onSubmit={onSubmit} className="flex flex-col gap-4">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="email" className="text-sm font-medium">
            {t.login.email}
          </label>
          {/* dir="ltr": an e-mail address and a password are always typed left-to-right */}
          <input
            id="email"
            type="email"
            autoComplete="email"
            dir="ltr"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="h-12 rounded-xl border border-field bg-card px-3.5 text-base"
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor="password" className="text-sm font-medium">
            {t.login.password}
          </label>
          <PasswordInput
            id="password"
            autoComplete={isLogin ? 'current-password' : 'new-password'}
            required
            minLength={isLogin ? 1 : 12}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="h-12 rounded-xl border border-field bg-card px-3.5 text-base"
          />
          {!isLogin && (
            <span className="text-[13px] text-muted">
              {t.login.min12}
            </span>
          )}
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
          {busy ? t.common.pleaseWait : isLogin ? t.login.signIn : t.login.createAccount}
        </button>
      </form>

      <p className="text-center text-[15px] text-muted">
        {isLogin ? t.login.newHere : t.login.haveAccount}
        <button
          type="button"
          onClick={() => {
            setMode(isLogin ? 'register' : 'login')
            setError(null)
          }}
          className="min-h-11 font-semibold text-brand underline"
        >
          {isLogin ? t.login.createAnAccount : t.login.signIn}
        </button>
      </p>
      <LanguageLink />
    </main>
  )
}