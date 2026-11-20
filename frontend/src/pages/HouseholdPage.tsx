/**
 * Household: who lives with you, and what each person may do.
 *
 * The API enforces every permission; this screen only HIDES the buttons a
 * person cannot use (it reads `my_role` from the API instead of working it out):
 *   member: view, leave
 *   admin : also add members, remove plain members
 *   owner : also change roles, transfer ownership
 */
import { useState, type FormEvent } from 'react'
import type { HouseholdMember } from '../api/types'
import { useAuth } from '../features/auth/AuthContext'
import { errorText } from '../i18n/errors'
import { useLocale } from '../i18n/LocaleProvider'
import {
  useAddMember,
  useChangeRole,
  useCreateHousehold,
  useLeaveHousehold,
  useMyHousehold,
  useRemoveMember,
  useTransferOwnership,
} from '../features/household/api'

/** Wrap an e-mail in invisible left-to-right marks so it keeps its shape inside
 *  Arabic text in a plain browser dialog (window.confirm cannot style anything). */
function isolate(text: string): string {
  return `\u2066${text}\u2069`
}

function ErrorBox({ error }: { error: unknown }) {
  const { t, locale } = useLocale()
  if (!error) return null
  return (
    <div role="alert" className="rounded-lg bg-danger-soft px-3 py-2.5 text-sm text-danger">
      {errorText(error, t, locale)}
    </div>
  )
}

/** No household yet: offer to create one. */
function CreateHousehold() {
  const { t } = useLocale()
  const create = useCreateHousehold()
  const [name, setName] = useState('')

  function onSubmit(event: FormEvent) {
    event.preventDefault()
    create.mutate(name.trim())
  }

  return (
    <main className="flex flex-col gap-6 px-5 pt-10">
      <div className="flex flex-col gap-3">
        <h1 className="text-2xl font-bold leading-tight tracking-tight">{t.household.shopTogether}</h1>
        <p className="text-[15px] leading-relaxed text-muted">
          {t.household.createIntro}
        </p>
      </div>
      <form onSubmit={onSubmit} className="flex flex-col gap-3.5">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="hname" className="text-sm font-medium">{t.household.name}</label>
          <input
            id="hname"
            required
            maxLength={100}
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="h-12 rounded-xl border border-field bg-card px-3.5 text-base"
          />
        </div>
        <ErrorBox error={create.error} />
        <button
          type="submit"
          disabled={create.isPending}
          className="h-13 rounded-2xl bg-brand text-base font-semibold text-white disabled:opacity-60"
        >
          {create.isPending ? t.common.creating : t.household.create}
        </button>
      </form>
      <p className="rounded-2xl border border-line bg-card p-4 text-[13px] leading-relaxed text-[#455249]">
        {t.household.someoneElse}
      </p>
    </main>
  )
}

export default function HouseholdPage() {
  const { t } = useLocale()
  const { user } = useAuth()
  const household = useMyHousehold()

  if (household.isPending) {
    return <p role="status" className="p-6 text-muted">{t.common.loading}</p>
  }
  if (household.isError) return <main className="p-6"><ErrorBox error={household.error} /></main>
  if (household.data === null) return <CreateHousehold />

  return <HouseholdView household={household.data} myEmail={user?.email ?? ''} />
}

function HouseholdView({
  household,
  myEmail,
}: {
  household: NonNullable<ReturnType<typeof useMyHousehold>['data']>
  myEmail: string
}) {
  const { t } = useLocale()
  const id = household.id
  const myRole = household.my_role
  const canManage = myRole === 'owner' || myRole === 'admin'

  const addMember = useAddMember(id)
  const removeMember = useRemoveMember(id)
  const leave = useLeaveHousehold(id)
  const changeRole = useChangeRole(id)
  const transfer = useTransferOwnership(id)

  const [email, setEmail] = useState('')
  const [requested, setRequested] = useState(false)
  const [openId, setOpenId] = useState<number | null>(null) // member whose actions are open

  const actionError =
    addMember.error ?? removeMember.error ?? leave.error ?? changeRole.error ?? transfer.error

  function onAdd(event: FormEvent) {
    event.preventDefault()
    setRequested(false)
    addMember.mutate(email.trim(), {
      onSuccess: () => {
        setRequested(true)
        setEmail('')
      },
    })
  }

  /** What may I do to THIS member? (the API checks again; this only hides buttons) */
  function actionsFor(m: HouseholdMember) {
    if (m.email === myEmail || m.role === 'owner') return null
    if (myRole === 'owner') return 'owner' as const
    if (myRole === 'admin' && m.role === 'member') return 'admin' as const
    return null
  }

  function confirmThen(text: string, run: () => void) {
    if (window.confirm(text)) run()
  }

  return (
    <main className="flex flex-col gap-6 px-5 pt-7">
      <header className="flex flex-col gap-1">
        <h1 className="text-2xl font-bold tracking-tight">{household.name}</h1>
        <span className="text-sm text-muted">{t.household.youAre(t.household.roles[myRole])}</span>
      </header>

      <section aria-label={t.household.members} className="flex flex-col gap-2">
        <h2 className="text-[13px] font-semibold uppercase tracking-wider text-muted">
          {t.list.withCount(t.household.members, household.members.length)}
        </h2>
        <ul className="rounded-2xl border border-line bg-card">
          {household.members.map((m) => {
            const level = actionsFor(m)
            const open = openId === m.user_id
            return (
              <li key={m.user_id} className="border-b border-line last:border-b-0">
                <div className="flex items-center gap-3 px-4 py-3">
                  <div
                    aria-hidden="true"
                    className="flex h-10 w-10 items-center justify-center rounded-full bg-brand-soft text-sm font-semibold text-brand-dark"
                  >
                    {m.email.slice(0, 2).toUpperCase()}
                  </div>
                  <div className="flex min-w-0 flex-1 flex-col">
                    {/* an e-mail is always left-to-right, even inside an Arabic screen */}
                    <span dir="ltr" className="truncate text-start text-[15px] font-semibold">{m.email}</span>
                    {m.email === myEmail && <span className="text-[13px] text-muted">{t.household.thatsYou}</span>}
                  </div>
                  <span className="rounded-full bg-[#ecEae3] px-2.5 py-1 text-xs font-semibold text-[#455249]">
                    {t.household.roles[m.role]}
                  </span>
                  {level !== null && (
                    <button
                      type="button"
                      onClick={() => setOpenId(open ? null : m.user_id)}
                      aria-expanded={open}
                      aria-label={t.household.manage(m.email)}
                      className="flex h-11 w-11 items-center justify-center text-muted"
                    >
                      <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="12" cy="5" r="1.8" /><circle cx="12" cy="12" r="1.8" /><circle cx="12" cy="19" r="1.8" /></svg>
                    </button>
                  )}
                </div>

                {open && level !== null && (
                  <div className="flex flex-col border-t border-line bg-ground px-4 py-1">
                    {level === 'owner' && (
                      <>
                        <button
                          type="button"
                          className="min-h-11 text-start text-[15px] font-medium"
                          onClick={() => {
                            changeRole.mutate({ userId: m.user_id, role: m.role === 'admin' ? 'member' : 'admin' })
                            setOpenId(null)
                          }}
                        >
                          {m.role === 'admin' ? t.household.makeMember : t.household.makeAdmin}
                        </button>
                        <button
                          type="button"
                          className="min-h-11 text-start text-[15px] font-medium"
                          onClick={() =>
                            confirmThen(
                              t.household.confirmTransfer(isolate(m.email)),
                              () => { transfer.mutate(m.user_id); setOpenId(null) },
                            )
                          }
                        >
                          {t.household.transfer}
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      className="min-h-11 text-start text-[15px] font-medium text-danger"
                      onClick={() =>
                        confirmThen(t.household.confirmRemove(isolate(m.email)), () => {
                          removeMember.mutate(m.user_id)
                          setOpenId(null)
                        })
                      }
                    >
                      {t.household.removeFrom}
                    </button>
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      </section>

      {canManage && (
        <section aria-label={t.household.addMember} className="flex flex-col gap-2">
          <h2 className="text-[13px] font-semibold uppercase tracking-wider text-muted">{t.household.addMember}</h2>
          <form onSubmit={onAdd} className="flex gap-2">
            <div className="flex-1">
              <label htmlFor="invite" className="sr-only">{t.household.inviteLabel}</label>
              <input
                id="invite"
                type="email"
                dir="ltr"
                required
                placeholder="name@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="h-12 w-full rounded-xl border border-field bg-card px-3.5 text-base"
              />
            </div>
            <button
              type="submit"
              disabled={addMember.isPending}
              className="h-12 rounded-xl bg-brand px-5 text-[15px] font-semibold text-white disabled:opacity-60"
            >
              {t.household.add}
            </button>
          </form>
          {/* ONE message whatever happened: the API never reveals whether the
              e-mail has an account. The member list above is the only truth. */}
          {requested && (
            <div role="status" className="rounded-lg bg-brand-soft px-3 py-2.5 text-[13px] leading-snug text-[#33453b]">
              {t.household.requestSent}
            </div>
          )}
        </section>
      )}

      <ErrorBox error={actionError} />

      <section className="flex flex-col gap-1 border-t border-line pt-2">
        <button
          type="button"
          className="min-h-12 text-start text-[15px] font-medium text-danger"
          onClick={() =>
            confirmThen(t.household.confirmLeave, () => leave.mutate())
          }
        >
          {t.household.leave}
        </button>
        <span className="text-xs leading-snug text-muted">
          {t.household.leaveHint}
        </span>
      </section>
    </main>
  )
}