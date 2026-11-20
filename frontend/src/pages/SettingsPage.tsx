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
import { useLocale } from '../i18n/LocaleProvider'
import { LOCALES, LOCALE_NAMES } from '../i18n/locale'

const inputClass = 'h-12 rounded-xl border border-field bg-card px-3.5 text-base'

function ChangePasswordForm() {
  const { t, locale } = useLocale()
  const change = useChangePassword()
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [again, setAgain] = useState('')
  const [problem, setProblem] = useState<string | null>(null)
  const [done, setDone] = useState(false)

  function onSubmit(event: FormEvent) {
    event.preventDefault()
    setDone(false)
    // checked here first, so the person is told at once without a round trip
    const found = newPasswordProblem(current, next, again, t)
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
    problem ?? (change.isError ? accountErrorMessage('change-password', change.error, t, locale) : null)

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-3">
      <div className="flex flex-col gap-1.5">
        <label htmlFor="cur" className="text-sm font-medium">{t.settings.current}</label>
        <input id="cur" type="password" autoComplete="current-password" required dir="ltr"
          value={current} onChange={(e) => setCurrent(e.target.value)} className={inputClass} />
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="new" className="text-sm font-medium">{t.settings.newPassword}</label>
        <input id="new" type="password" autoComplete="new-password" required dir="ltr"
          value={next} onChange={(e) => setNext(e.target.value)} className={inputClass} />
        <span className="text-[13px] text-muted">{t.login.min12}</span>
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="again" className="text-sm font-medium">{t.settings.again}</label>
        <input id="again" type="password" autoComplete="new-password" required dir="ltr"
          value={again} onChange={(e) => setAgain(e.target.value)} className={inputClass} />
      </div>

      {shownError !== null && (
        <div role="alert" className="rounded-lg bg-danger-soft px-3 py-2.5 text-sm text-danger">{shownError}</div>
      )}
      {done && (
        <div role="status" className="rounded-lg bg-brand-soft px-3 py-2.5 text-sm text-brand-dark">
          {t.settings.changed}
        </div>
      )}

      <button type="submit" disabled={change.isPending}
        className="h-12 rounded-xl bg-brand text-base font-semibold text-white disabled:opacity-60">
        {change.isPending ? t.common.pleaseWait : t.settings.change}
      </button>
    </form>
  )
}

function DeleteAccount() {
  const { t, locale } = useLocale()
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
        {t.settings.deleteAccount}
      </button>
    )
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-3 rounded-2xl border border-line bg-card p-4">
      <p className="text-sm leading-relaxed">
        {t.settings.deleteWarning}
      </p>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="delpw" className="text-sm font-medium">{t.settings.typePassword}</label>
        <input id="delpw" type="password" autoComplete="current-password" required dir="ltr"
          value={password} onChange={(e) => setPassword(e.target.value)} className={inputClass} />
      </div>

      {del.isError && (
        <div role="alert" className="rounded-lg bg-danger-soft px-3 py-2.5 text-sm text-danger">
          {accountErrorMessage('delete-account', del.error, t, locale)}
        </div>
      )}

      <div className="flex gap-2">
        <button type="button" onClick={() => { setOpen(false); setPassword(''); del.reset() }}
          className="h-12 flex-1 rounded-xl border border-field text-base font-medium">{t.common.cancel}</button>
        <button type="submit" disabled={del.isPending}
          className="h-12 flex-1 rounded-xl bg-danger text-base font-semibold text-white disabled:opacity-60">
          {del.isPending ? t.common.pleaseWait : t.settings.deleteConfirm}
        </button>
      </div>
    </form>
  )
}

/** English / العربية. Each name is written in its own script, so it can always be found. */
function LanguageSwitch() {
  const { locale, setLocale, t } = useLocale()
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-[13px] font-semibold uppercase tracking-wider text-muted">{t.language.title}</h2>
      {/* role="radiogroup": one choice out of two, announced that way by screen readers */}
      <div role="radiogroup" aria-label={t.language.title} className="flex gap-2">
        {LOCALES.map((option) => (
          <button
            key={option}
            type="button"
            role="radio"
            aria-checked={option === locale}
            // the name is in ITS language: tell the screen reader which one
            lang={option}
            onClick={() => setLocale(option)}
            className={`min-h-12 flex-1 rounded-xl border text-base font-medium ${
              option === locale ? 'border-brand bg-brand-soft text-brand-dark' : 'border-field bg-card'
            }`}
          >
            {LOCALE_NAMES[option]}
          </button>
        ))}
      </div>
      <span className="text-[13px] text-muted">{t.language.hint}</span>
    </section>
  )
}

export default function SettingsPage() {
  const { t } = useLocale()
  const { user, logout } = useAuth()
  const navigate = useNavigate()

  return (
    <div className="flex flex-col gap-6 px-5 pt-7">
      <header className="flex flex-col gap-1">
        <h1 className="text-[26px] font-bold tracking-tight">{t.settings.title}</h1>
        {/* <bdi dir="ltr">: the e-mail keeps its left-to-right shape inside an Arabic line */}
        <span className="text-sm text-muted"><bdi dir="ltr">{user?.email}</bdi></span>
      </header>

      <LanguageSwitch />

      <section className="flex flex-col gap-3">
        <h2 className="text-[13px] font-semibold uppercase tracking-wider text-muted">{t.settings.password}</h2>
        <ChangePasswordForm />
      </section>

      <section className="flex flex-col gap-1 border-t border-line pt-3">
        <button type="button"
          onClick={() => { logout(); navigate('/login', { replace: true }) }}
          className="min-h-12 self-start text-[15px] font-medium">
          {t.settings.signOut}
        </button>
        <DeleteAccount />
      </section>
    </div>
  )
}