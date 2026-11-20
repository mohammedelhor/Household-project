/**
 * Lists: every list you can open. (Moved here from the old Home screen: Home
 * now answers "what do I need?", this tab is where the lists themselves live.)
 */
import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import type { ShoppingListSummary } from '../api/types'
import ScopeTag from '../components/ScopeTag'
import { useCreatePersonalList, useLists } from '../features/lists/api'
import { errorText } from '../i18n/errors'
import { useLocale } from '../i18n/LocaleProvider'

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
      {/* rtl:-scale-x-100 mirrors the arrow so it points the way people read */}
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="text-muted rtl:-scale-x-100"><path d="M9 6l6 6-6 6" /></svg>
    </Link>
  )
}

/** Shown when the user has no personal list yet. */
function CreateListForm() {
  const { t, locale } = useLocale()
  const create = useCreatePersonalList()
  // the suggested name is in the person's language (they can change it)
  const [name, setName] = useState(t.lists.defaultName)

  function onSubmit(event: FormEvent) {
    event.preventDefault()
    create.mutate(name.trim())
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-3 rounded-2xl border border-line bg-card p-4">
      <label htmlFor="list-name" className="text-sm font-medium">
        {t.lists.namePrompt}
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
          {/* English: the server's own sentence. Arabic: a sentence chosen by status. */}
          {errorText(create.error, t, locale)}
        </div>
      )}
      <button
        type="submit"
        disabled={create.isPending}
        className="h-12 rounded-xl bg-brand font-semibold text-white disabled:opacity-60"
      >
        {create.isPending ? t.common.creating : t.lists.create}
      </button>
    </form>
  )
}

export default function ListsPage() {
  const { t, locale } = useLocale()
  const lists = useLists()
  const hasPersonalList = lists.data?.some((l) => l.scope_type === 'user') ?? false

  // A failure to LOAD gets its own sentence ("could not load your lists") when
  // the error has no more specific text; otherwise show the specific text.
  const loadError =
    lists.isError
      ? errorText(lists.error, t, locale) === t.common.somethingWrong
        ? t.lists.loadFailed
        : errorText(lists.error, t, locale)
      : null

  return (
    <main className="flex flex-col gap-5 px-5 pt-7">
      <h1 className="text-[26px] font-bold tracking-tight">{t.lists.title}</h1>

      <section aria-label={t.lists.title} className="flex flex-col gap-3">
        {lists.isPending && <p role="status" className="text-muted">{t.common.loading}</p>}
        {loadError !== null && (
          <div role="alert" className="flex flex-col items-start gap-2.5 rounded-lg bg-danger-soft px-3 py-2.5 text-sm text-danger">
            <span>{loadError}</span>
            <button
              type="button"
              onClick={() => void lists.refetch()}
              disabled={lists.isFetching}
              className="min-h-11 rounded-lg bg-brand px-4 text-sm font-semibold text-white disabled:opacity-60"
            >
              {lists.isFetching ? t.common.trying : t.common.tryAgain}
            </button>
          </div>
        )}
        {lists.data?.map((list) => <ListCard key={list.id} list={list} />)}
        {lists.isSuccess && !hasPersonalList && <CreateListForm />}
      </section>
    </main>
  )
}