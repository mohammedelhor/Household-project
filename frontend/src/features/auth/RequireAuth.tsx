/** يغلّف الشاشات التي تحتاج مستخدماً مسجّلاً؛ غيره يُرسَل إلى /login. */
import { Navigate, Outlet } from 'react-router-dom'
import { useAuth } from './AuthContext'

export default function RequireAuth() {
  const { user, loading } = useAuth()

  if (loading) {
    return (
      <p role="status" className="p-6 text-muted">
        Loading…
      </p>
    )
  }
  if (user === null) return <Navigate to="/login" replace />
  return <Outlet />
}