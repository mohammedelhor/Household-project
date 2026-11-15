/**
 * Lists: every list you can open. (Moved here from the old Home screen: Home
 * now answers "what do I need?", this tab is where the lists themselves live.)
 */
import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { ApiError } from '../api/client'
import type { ShoppingListSummary } from '../api/types'
import ScopeTag from '../components/ScopeTag'
import { useCreatePersonalList, useLists } from '../features/lists/api'

function ListCard({ list }: { list: ShoppingListSummary }) {
  return (
    <Link
      to={`/lists/${list.id}`}
      className="flex items-center gap-3.5 rounded-2xl border border-line bg-card p-4"
    >
      <div className="flex flex-1 flex-col gap-1">
        <div className="text-base font-semibold">{list.name}</div>
        <div>
          <ScopeTag scope={list.scope_type} />
        </div>
      </div>
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="text-muted"><path d="M9 6l6 6-6 6" /></svg>
    </Link>
  )
}

/** Shown when the user has no personal list yet. */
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

export default function ListsPage() {
  const lists = useLists()
  const hasPersonalList = lists.data?.some((l) => l.scope_type === 'user') ?? false

  return (
    <main className="flex flex-col gap-5 px-5 pt-7">
      <h1 className="text-[26px] font-bold tracking-tight">Lists</h1>

      <section aria-label="Lists" className="flex flex-col gap-3">
        {lists.isPending && <p role="status" className="text-muted">Loading…</p>}
        {lists.isError && (
          <div role="alert" className="flex flex-col items-start gap-2.5 rounded-lg bg-danger-soft px-3 py-2.5 text-sm text-danger">
            <span>{lists.error instanceof ApiError ? lists.error.message : 'Could not load your lists.'}</span>
            <button
              type="button"
              onClick={() => void lists.refetch()}
              disabled={lists.isFetching}
              className="min-h-11 rounded-lg bg-brand px-4 text-sm font-semibold text-white disabled:opacity-60"
            >
              {lists.isFetching ? 'Trying…' : 'Try again'}
            </button>
          </div>
        )}
        {lists.data?.map((list) => <ListCard key={list.id} list={list} />)}
        {lists.isSuccess && !hasPersonalList && <CreateListForm />}
      </section>
    </main>
  )
}