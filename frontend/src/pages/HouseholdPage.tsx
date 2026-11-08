/**
 * الأسرة: من يعيش معك وماذا يستطيع كل واحد.
 *
 * الـ API يفرض كل صلاحية؛ هذه الشاشة فقط تُخفي الأزرار التي لا يستطيعها المستخدم
 * (تقرأ my_role من الـ API ولا تحسبه بنفسها):
 *   member: يعرض ويغادر
 *   admin : وأيضاً يضيف أعضاء ويزيل الأعضاء العاديين
 *   owner : وأيضاً يغيّر الأدوار وينقل الملكية
 */
import { useState, type FormEvent } from 'react'
import { ApiError } from '../api/client'
import type { HouseholdMember, Role } from '../api/types'
import { useAuth } from '../features/auth/AuthContext'
import {
  useAddMember,
  useChangeRole,
  useCreateHousehold,
  useLeaveHousehold,
  useMyHousehold,
  useRemoveMember,
  useTransferOwnership,
} from '../features/household/api'

const ROLE_LABEL: Record<Role, string> = { owner: 'Owner', admin: 'Admin', member: 'Member' }

function message(e: unknown): string {
  return e instanceof ApiError ? e.message : 'Something went wrong.'
}

function ErrorBox({ error }: { error: unknown }) {
  if (!error) return null
  return (
    <div role="alert" className="rounded-lg bg-danger-soft px-3 py-2.5 text-sm text-danger">
      {message(error)}
    </div>
  )
}

/** لا أسرة بعد: اعرض إنشاء واحدة. */
function CreateHousehold() {
  const create = useCreateHousehold()
  const [name, setName] = useState('')

  function onSubmit(event: FormEvent) {
    event.preventDefault()
    create.mutate(name.trim())
  }

  return (
    <main className="flex flex-col gap-6 px-5 pt-10">
      <div className="flex flex-col gap-3">
        <h1 className="text-2xl font-bold leading-tight tracking-tight">Shop together</h1>
        <p className="text-[15px] leading-relaxed text-muted">
          Create a household to share one list with the people you live with. Your personal list
          stays yours.
        </p>
      </div>
      <form onSubmit={onSubmit} className="flex flex-col gap-3.5">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="hname" className="text-sm font-medium">Household name</label>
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
          {create.isPending ? 'Creating…' : 'Create household'}
        </button>
      </form>
      <p className="rounded-2xl border border-line bg-card p-4 text-[13px] leading-relaxed text-[#455249]">
        Someone else already has a household? Ask them to add your e-mail from their Household
        screen. You will appear in their member list and your lists will update.
      </p>
    </main>
  )
}

export default function HouseholdPage() {
  const { user } = useAuth()
  const household = useMyHousehold()

  if (household.isPending) {
    return <p role="status" className="p-6 text-muted">Loading…</p>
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
  const [openId, setOpenId] = useState<number | null>(null) // العضو الذي فُتحت إجراءاته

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

  /** ماذا أستطيع أن أفعل بهذا العضو؟ (الـ API يتحقق مرة أخرى؛ هذا فقط يُخفي الأزرار) */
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
        <span className="text-sm text-muted">You are {myRole === 'admin' ? 'an' : 'a'} {myRole}</span>
      </header>

      <section aria-label="Members" className="flex flex-col gap-2">
        <h2 className="text-[13px] font-semibold uppercase tracking-wider text-muted">
          Members · {household.members.length}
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
                    <span className="truncate text-[15px] font-semibold">{m.email}</span>
                    {m.email === myEmail && <span className="text-[13px] text-muted">That's you</span>}
                  </div>
                  <span className="rounded-full bg-[#ecEae3] px-2.5 py-1 text-xs font-semibold text-[#455249]">
                    {ROLE_LABEL[m.role]}
                  </span>
                  {level !== null && (
                    <button
                      type="button"
                      onClick={() => setOpenId(open ? null : m.user_id)}
                      aria-expanded={open}
                      aria-label={`Manage ${m.email}`}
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
                          className="min-h-11 text-left text-[15px] font-medium"
                          onClick={() => {
                            changeRole.mutate({ userId: m.user_id, role: m.role === 'admin' ? 'member' : 'admin' })
                            setOpenId(null)
                          }}
                        >
                          {m.role === 'admin' ? 'Make plain member' : 'Make admin'}
                        </button>
                        <button
                          type="button"
                          className="min-h-11 text-left text-[15px] font-medium"
                          onClick={() =>
                            confirmThen(
                              `Make ${m.email} the owner? You will become an admin.`,
                              () => { transfer.mutate(m.user_id); setOpenId(null) },
                            )
                          }
                        >
                          Transfer ownership…
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      className="min-h-11 text-left text-[15px] font-medium text-danger"
                      onClick={() =>
                        confirmThen(`Remove ${m.email} from the household?`, () => {
                          removeMember.mutate(m.user_id)
                          setOpenId(null)
                        })
                      }
                    >
                      Remove from household
                    </button>
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      </section>

      {canManage && (
        <section aria-label="Add a member" className="flex flex-col gap-2">
          <h2 className="text-[13px] font-semibold uppercase tracking-wider text-muted">Add a member</h2>
          <form onSubmit={onAdd} className="flex gap-2">
            <div className="flex-1">
              <label htmlFor="invite" className="sr-only">E-mail of a registered account</label>
              <input
                id="invite"
                type="email"
                required
                placeholder="their@email.com"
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
              Add
            </button>
          </form>
          {/* رسالة واحدة أياً كانت النتيجة: الـ API لا يكشف إن كان للبريد حساب.
              قائمة الأعضاء أعلاه هي الحقيقة الوحيدة. */}
          {requested && (
            <div role="status" className="rounded-lg bg-brand-soft px-3 py-2.5 text-[13px] leading-snug text-[#33453b]">
              Request sent. If this e-mail belongs to a registered account that isn't already in a
              household, they'll appear in the list above.
            </div>
          )}
        </section>
      )}

      <ErrorBox error={actionError} />

      <section className="flex flex-col gap-1 border-t border-line pt-2">
        <button
          type="button"
          className="min-h-12 text-left text-[15px] font-medium text-danger"
          onClick={() =>
            confirmThen('Leave this household?', () => leave.mutate())
          }
        >
          Leave household
        </button>
        <span className="text-xs leading-snug text-muted">
          As owner, transfer ownership before leaving. If you are the last member, leaving archives
          the household.
        </span>
      </section>
    </main>
  )
}