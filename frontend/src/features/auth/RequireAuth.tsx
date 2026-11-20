/** Wraps the screens that need a signed-in user; others are sent to /login. */
import { Navigate, Outlet } from 'react-router-dom'
import { useLocale } from '../../i18n/LocaleProvider'
import { useAuth } from './AuthContext'

export default function RequireAuth() {
  const { t } = useLocale()
  const { user, loading, connectionProblem, retryConnection } = useAuth()

  if (loading) {
    return (
      <p role="status" className="p-6 text-muted">
        {t.common.loading}
      </p>
    )
  }

  // We hold a saved sign-in but could not reach the server to confirm it.
  // Sending the person to the login page here would be wrong (they ARE signed
  // in) and would make a weak connection look like a logout.
  if (connectionProblem) {
    return (
      <main className="mx-auto flex max-w-md flex-col items-start gap-3 px-5 pt-16">
        <h1 role="alert" className="text-xl font-bold">{t.auth.serverDown}</h1>
        <p className="text-[15px] leading-relaxed text-muted">
          {t.auth.stillSignedIn}
        </p>
        <button
          type="button"
          onClick={retryConnection}
          className="h-12 rounded-xl bg-brand px-6 text-[15px] font-semibold text-white"
        >
          {t.common.tryAgain}
        </button>
      </main>
    )
  }

  if (user === null) return <Navigate to="/login" replace />
  return <Outlet />
}
