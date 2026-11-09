/**
 * Settings: who I am, change my password, sign out, delete my account.
 *
 * The API checks the password again for both sensitive actions, so even
 * someone holding an unlocked phone cannot change or delete the account
 * without knowing it.
 */
import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../features/auth/AuthContext'
import { useChangePassword, useDeleteAccount } from '../features/account/api'
import { accountErrorMessage, newPasswordProblem } from '../features/account/messages'

const inputClass = 'h-12 rounded-xl border border-field bg-card px-3.5 text-base'

function ChangePasswordForm() {
  const change = useChangePassword()
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [again, setAgain] = useState('')
  const [problem, setProblem] = useState<string | null>(null)
  const [done, setDone] = useState(false)

  function onSubmit(event: FormEvent) {
    event.preventDefault()
    setDone(false)
    const found = newPasswordProblem(current, next, again)
    setProblem(found)
    if (found !== null) return
    change.mutate(
      { currentPassword: current, newPassword: next },
      {
        onSuccess: () => {
          setCurrent('')
          setNext('')
          setAgain('')
          setDone(true)
        },
      },
    )
  }

  const shownError =
    problem ?? (change.isError ? accountErrorMessage('change-password', change.error) : null)

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-3">
      <div className="flex flex-col gap-1.5">
        <label htmlFor="cur" className="text-sm font-medium">Current password</label>
        <input id="cur" type="password" autoComplete="current-password" required
          value={current} onChange={(e) => setCurrent(e.target.value)} className={inputClass} />
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="new" className="text-sm font-medium">New password</label>
        <input id="new" type="password" autoComplete="new-password" required
          value={next} onChange={(e) => setNext(e.target.value)} className={inputClass} />
        <span className="text-[13px] text-muted">At least 12 characters.</span>
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="again" className="text-sm font-medium">New password again</label>
        <input id="again" type="password" autoComplete="new-password" required
          value={again} onChange={(e) => setAgain(e.target.value)} className={inputClass} />
      </div>

      {shownError !== null && (
        <div role="alert" className="rounded-lg bg-danger-soft px-3 py-2.5 text-sm text-danger">{shownError}</div>
      )}
      {done && (
        <div role="status" className="rounded-lg bg-brand-soft px-3 py-2.5 text-sm text-brand-dark">
          Password changed.
        </div>
      )}

      <button type="submit" disabled={change.isPending}
        className="h-12 rounded-xl bg-brand text-base font-semibold text-white disabled:opacity-60">
        {change.isPending ? 'Please wait…' : 'Change password'}
      </button>
    </form>
  )
}

function DeleteAccount() {
  const { logout } = useAuth()
  const navigate = useNavigate()
  const del = useDeleteAccount()
  const [open, setOpen] = useState(false)
  const [password, setPassword] = useState('')

  function onSubmit(event: FormEvent) {
    event.preventDefault()
    del.mutate(password, {
      onSuccess: () => {
        logout() // forget the token and every cached screen
        navigate('/login', { replace: true })
      },
    })
  }

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)}
        className="min-h-12 self-start text-[15px] font-medium text-danger">
        Delete my account…
      </button>
    )
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-3 rounded-2xl border border-line bg-card p-4">
      <p className="text-sm leading-relaxed">
        This removes your email and signs you out for good. Your personal list is archived and you leave
        your household. This cannot be undone.
      </p>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="delpw" className="text-sm font-medium">Type your password to confirm</label>
        <input id="delpw" type="password" autoComplete="current-password" required
          value={password} onChange={(e) => setPassword(e.target.value)} className={inputClass} />
      </div>

      {del.isError && (
        <div role="alert" className="rounded-lg bg-danger-soft px-3 py-2.5 text-sm text-danger">
          {accountErrorMessage('delete-account', del.error)}
        </div>
      )}

      <div className="flex gap-2">
        <button type="button" onClick={() => { setOpen(false); setPassword(''); del.reset() }}
          className="h-12 flex-1 rounded-xl border border-field text-base font-medium">Cancel</button>
        <button type="submit" disabled={del.isPending}
          className="h-12 flex-1 rounded-xl bg-danger text-base font-semibold text-white disabled:opacity-60">
          {del.isPending ? 'Please wait…' : 'Delete account'}
        </button>
      </div>
    </form>
  )
}

export default function SettingsPage() {
  const { user, logout } = useAuth()
  const navigate = useNavigate()

  return (
    <div className="flex flex-col gap-6 px-5 pt-7">
      <header className="flex flex-col gap-1">
        <h1 className="text-[26px] font-bold tracking-tight">Settings</h1>
        <span className="text-sm text-muted">{user?.email}</span>
      </header>

      <section className="flex flex-col gap-3">
        <h2 className="text-[13px] font-semibold uppercase tracking-wider text-muted">Password</h2>
        <ChangePasswordForm />
      </section>

      <section className="flex flex-col gap-1 border-t border-line pt-3">
        <button type="button"
          onClick={() => { logout(); navigate('/login', { replace: true }) }}
          className="min-h-12 self-start text-[15px] font-medium">
          Sign out
        </button>
        <DeleteAccount />
      </section>
    </div>
  )
}