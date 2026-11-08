/** "Your lists": القوائم التي تستطيع فتحها + "Likely needed soon" المختصرة. */
import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { ApiError } from '../api/client'
import type { ShoppingListSummary } from '../api/types'
import { useAuth } from '../features/auth/AuthContext'
import { useCreatePersonalList, useLists } from '../features/lists/api'
import { useSuggestions } from '../features/suggestions/api'
import { historyHint, statusClasses, statusLabel } from '../features/suggestions/format'

/** بطاقة واحدة في قائمة القوائم. */
function ListCard({ list }: { list: ShoppingListSummary }) {
  return (
    <Link
      to={`/lists/${list.id}`}
      className="flex items-center gap-3.5 rounded-2xl border border-line bg-card p-4"
    >
      <div className="flex-1">
        <div className="text-base font-semibold">{list.name}</div>
        <div className="text-[13px] text-muted">
          {list.scope_type === 'household' ? 'Household list' : 'Personal list'}
        </div>
      </div>
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="text-muted"><path d="M9 6l6 6-6 6" /></svg>
    </Link>
  )
}

/** تظهر حين لا توجد للمستخدم قائمة شخصية بعد. */
function CreateListForm() {
  const create = useCreatePersonalList()
  const [name, setName] = useState('Weekly shop')

  function onSubmit(event: FormEvent) {
    event.preventDefault()
    create.mutate(name.trim())
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-3 rounded-2xl border border-line bg-card p-4">
      <label htmlFor="list-name" className="text-sm font-medium">
        Name your personal list
      </label>
      <input
        id="list-name"
        required
        maxLength={100}
        value={name}
        onChange={(e) => setName(e.target.value)}
        className="h-12 rounded-xl border border-field bg-card px-3.5 text-base"
      />
      {create.error !== null && (
        <div role="alert" className="rounded-lg bg-danger-soft px-3 py-2.5 text-sm text-danger">
          {create.error instanceof ApiError ? create.error.message : 'Something went wrong.'}
        </div>
      )}
      <button
        type="submit"
        disabled={create.isPending}
        className="h-12 rounded-xl bg-brand font-semibold text-white disabled:opacity-60"
      >
        {create.isPending ? 'Creating…' : 'Create list'}
      </button>
    </form>
  )
}

export default function HomePage() {
  const { user, logout } = useAuth()
  const lists = useLists()
  const suggestions = useSuggestions()

  const hasPersonalList = lists.data?.some((l) => l.scope_type === 'user') ?? false
  // أول ثلاثة فقط (الملف مرتب أصلاً بالأكثر إلحاحاً)
  const soon = suggestions.data?.suggestions.slice(0, 3) ?? []

  return (
    <main className="flex flex-col gap-6 px-5 pt-7">
      <header className="flex items-center justify-between">
        <h1 className="text-2xl font-bold tracking-tight">Your lists</h1>
        <button
          type="button"
          onClick={logout}
          aria-label={`Sign out ${user?.email ?? ''}`}
          className="min-h-11 rounded-full bg-brand-soft px-4 text-sm font-semibold text-brand-dark"
        >
          Sign out
        </button>
      </header>

      {/* ---- القوائم ---- */}
      <section aria-label="Lists" className="flex flex-col gap-3">
        {lists.isPending && <p role="status" className="text-muted">Loading…</p>}
        {lists.isError && (
          <p role="alert" className="rounded-lg bg-danger-soft px-3 py-2.5 text-sm text-danger">
            {lists.error instanceof ApiError ? lists.error.message : 'Could not load your lists.'}
          </p>
        )}
        {lists.data?.map((list) => <ListCard key={list.id} list={list} />)}
        {lists.isSuccess && !hasPersonalList && <CreateListForm />}
      </section>

      {/* ---- Likely needed soon ---- */}
      <section aria-label="Likely needed soon" className="flex flex-col gap-3">
        <div className="flex items-baseline justify-between">
          <h2 className="text-lg font-semibold">Likely needed soon</h2>
          <Link to="/suggestions" className="min-h-11 content-center text-sm font-medium text-brand">
            See all
          </Link>
        </div>

        {suggestions.isError && (
          <p className="text-sm text-muted">Suggestions are not available yet.</p>
        )}
        {suggestions.isSuccess && soon.length === 0 && (
          <p className="text-sm text-muted">
            Nothing to suggest yet. Mark items as purchased and suggestions will appear.
          </p>
        )}
        {soon.length > 0 && (
          <div className="flex flex-col rounded-2xl border border-line bg-card">
            {soon.map((s) => (
              <div
                key={`${s.scope_type}-${s.scope_id}-${s.product_id}`}
                className="flex items-center gap-3 border-b border-line px-4 py-3.5 last:border-b-0"
              >
                <div className="flex flex-1 flex-col gap-1">
                  <span className="text-base font-semibold">{s.product_name}</span>
                  <span className="text-[13px] text-muted">
                    {s.already_on_list ? 'On your list' : historyHint(s.history_strength)}
                  </span>
                </div>
                <span className={`whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ${statusClasses(s.status)}`}>
                  {statusLabel(s)}
                </span>
              </div>
            ))}
          </div>
        )}
        <p className="text-xs leading-snug text-muted">
          Dates are estimates from your past purchases, not promises.
        </p>
      </section>
    </main>
  )
}