/**
 * Home: what you may need, when, and what to do about it.
 *
 * It answers three questions, in this order:
 *   1. What might I need?      -> the product cards
 *   2. When?                   -> the coloured pill + the reason line
 *   3. What should I do?       -> the "Add" button on the card
 * Your lists come AFTER, as a shortcut: they are the tools, not the point.
 *
 * It has six states (data, empty, loading, offline, still learning, stale).
 * WHICH one to draw is decided by `homeView` (features/suggestions/home.ts),
 * where it is unit-tested; this file only draws.
 */
import { useState } from 'react'
import { Link } from 'react-router-dom'
import type { ShoppingListSummary, Suggestion } from '../api/types'
import ScopeTag from '../components/ScopeTag'
import SuggestionAction from '../components/SuggestionAction'
import { useAuth } from '../features/auth/AuthContext'
import { useLists } from '../features/lists/api'
import { useSuggestions } from '../features/suggestions/api'
import { useDismissFlow } from '../features/suggestions/useDismissFlow'
import { statusClasses, statusLabel } from '../features/suggestions/format'
import {
  formatDay,
  homeView,
  reasonLine,
  strengthLine,
  type HomeGroups,
} from '../features/suggestions/home'

const suggestionKey = (s: Suggestion) => `${s.scope_type}-${s.scope_id}-${s.product_id}`

// ---------------------------------------------------------------------------
// Small pieces
// ---------------------------------------------------------------------------

function Heading({ children, className = 'text-muted' }: { children: string; className?: string }) {
  return (
    <h2 className={`text-[13px] font-semibold uppercase tracking-wider ${className}`}>{children}</h2>
  )
}

/** The action of a card: add it to the right list, or say it is already there. */
// function CardAction({ s, lists }: { s: Suggestion; lists: ShoppingListSummary[] }) {
//   if (s.already_on_list && s.on_list_id !== null) {
//     return (
//       <Link to={`/lists/${s.on_list_id}`} className="flex min-h-11 items-center text-sm font-semibold text-brand">
//         On your list
//       </Link>
//     )
//   }
//   const target = targetList(s, lists)
//   // No list of that kind yet (for example a personal rhythm but no personal
//   // list): send the person to the Lists tab, where they can create one.
//   const to = target ? `/lists/${target.id}/add?q=${encodeURIComponent(s.product_name)}` : '/lists'
//   return (
//     <Link
//       to={to}
//       className="flex min-h-11 min-w-16 items-center justify-center rounded-xl bg-brand px-4 text-sm font-semibold text-white"
//     >
//       {target ? 'Add' : 'Open lists'}
//     </Link>
//   )
// }

function NeededCard({ s, lists, now, staleDays, onDismiss }: { s: Suggestion; lists: ShoppingListSummary[]; now: number; staleDays: number | null; onDismiss: (s: Suggestion) => void }) {  return (
    <div className="flex items-center gap-3 border-b border-line px-4 py-3 last:border-b-0">
      <div className="flex flex-1 flex-col gap-0.5">
        <div className="flex items-center gap-2">
          <span className="text-base font-semibold">{s.product_name}</span>
          <ScopeTag scope={s.scope_type} />
        </div>
        <span className="text-[13px] text-muted">{reasonLine(s, now)}</span>
        <span className="text-xs text-muted">{strengthLine(s, staleDays)}</span>
      </div>
      <div className="flex flex-col items-end gap-1.5">
        <span className={`whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ${statusClasses(s.status)}`}>
          {statusLabel(s)}
        </span>
        <SuggestionAction s={s} lists= {lists} />
        <button
          type="button"
          onClick={() => onDismiss(s)}
          className="flex min-h-11 items-center px-1 text-[13px] font-medium text-muted"
        >
          Not needed
        </button>
      </div>
    </div>
  )
}

function UpcomingRow({ s, lists }: { s: Suggestion; lists: ShoppingListSummary[] }) {
  return (
    <div className="flex items-center gap-3 border-b border-line px-4 py-2.5 last:border-b-0">
      <div className="flex flex-1 flex-col gap-0.5">
        <div className="flex items-center gap-2">
          <span className="text-[15px] font-semibold">{s.product_name}</span>
          <ScopeTag scope={s.scope_type} />
        </div>
        {s.expected_date !== null && (
          <span className="text-[13px] text-muted">Likely needed around {formatDay(s.expected_date)}</span>
        )}
      </div>
      {s.already_on_list && s.on_list_id !== null ? (
        <SuggestionAction s={s} lists= {lists} />
      ) : (
        <span className={`whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ${statusClasses(s.status)}`}>
          {statusLabel(s)}
        </span>
      )}
    </div>
  )
}

/** Needed now + Coming up (the "ready" state, and also stale). */
function Priorities({ groups, lists, now, staleDays, onDismiss }: { groups: HomeGroups; lists: ShoppingListSummary[]; now: number; staleDays: number | null; onDismiss: (s: Suggestion) => void }) {  return (
    <>
      {groups.needed.length > 0 && (
        <section aria-label="Needed now" className="flex flex-col gap-2">
          <Heading className="text-danger">Needed now</Heading>
          <div className="rounded-2xl border border-line bg-card">
            {groups.needed.map((s) => (
            <NeededCard key={suggestionKey(s)} s={s} lists={lists} now={now} staleDays={staleDays} onDismiss={onDismiss} />
            ))}
          </div>
        </section>
      )}

      {groups.upcoming.length > 0 && (
        <section aria-label="Coming up" className="flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <Heading>Coming up</Heading>
            <Link to="/suggestions" className="flex min-h-11 items-center text-sm font-semibold text-brand">
              See all{groups.hidden > 0 ? ` (+${groups.hidden})` : ''}
            </Link>
          </div>
          <div className="-mt-2 rounded-2xl border border-line bg-card">
            {groups.upcoming.map((s) => <UpcomingRow key={suggestionKey(s)} s={s} lists={lists} />)}
          </div>
        </section>
      )}

      {groups.needed.length === 0 && groups.upcoming.length === 0 && (
        <p className="rounded-2xl border border-line bg-card px-4 py-3.5 text-sm text-muted">
          Nothing is expected soon. See all suggestions for what comes later.
        </p>
      )}
    </>
  )
}

/** Products that do not have enough history for a date yet. */
function Learning({ items }: { items: Suggestion[] }) {
  if (items.length === 0) return null
  return (
    <section aria-label="Not enough history yet" className="flex flex-col gap-2">
      <Heading>Not enough history yet</Heading>
      <div className="rounded-2xl border border-line bg-card">
        {items.map((s) => (
          <div key={suggestionKey(s)} className="flex flex-col gap-0.5 border-b border-line px-4 py-3 last:border-b-0">
            <div className="flex items-center gap-2">
              <span className="text-base font-semibold">{s.product_name}</span>
              <ScopeTag scope={s.scope_type} />
            </div>
            <span className="text-[13px] text-muted">
              Buy it a couple more times and we can estimate when you'll need it.
            </span>
          </div>
        ))}
      </div>
    </section>
  )
}

/** Shortcuts to the lists (the tools). The full screen is the Lists tab. */
function ListShortcuts({ lists, loading }: { lists: ShoppingListSummary[]; loading: boolean }) {
  return (
    <section aria-label="Your lists" className="flex flex-col gap-2">
      <Heading>Your lists</Heading>
      {loading && <p role="status" className="text-sm text-muted">Loading…</p>}
      {!loading && lists.length === 0 && (
        <Link to="/lists" className="rounded-2xl border border-line bg-card px-4 py-3.5 text-[15px] font-semibold text-brand">
          Create your list
        </Link>
      )}
      {lists.length > 0 && (
        <div className="rounded-2xl border border-line bg-card">
          {lists.map((l) => (
            <Link
              key={l.id}
              to={`/lists/${l.id}`}
              className="flex min-h-14 items-center gap-3 border-b border-line px-4 py-1.5 last:border-b-0"
            >
              <div className="flex flex-1 flex-col gap-0.5">
                <span className="text-[15px] font-semibold">{l.name}</span>
                <span className="text-[13px] text-muted">
                  {l.scope_type === 'household' ? 'Household list' : 'Only you'}
                </span>
              </div>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="text-muted"><path d="M9 6l6 6-6 6" /></svg>
            </Link>
          ))}
        </div>
      )}
    </section>
  )
}

function SkeletonBar({ className }: { className: string }) {
  return <div className={`rounded-md bg-line ${className}`} />
}

function LoadingState() {
  return (
    <div role="status" aria-label="Loading your home" className="flex flex-col gap-5">
      {[0, 1].map((i) => (
        <div key={i} className="flex flex-col gap-2">
          <SkeletonBar className="h-3.5 w-24" />
          <div className="flex flex-col gap-3 rounded-2xl border border-line bg-card p-4">
            <SkeletonBar className="h-4 w-24" />
            <SkeletonBar className="h-3 w-56" />
            <SkeletonBar className="h-3 w-36" />
          </div>
        </div>
      ))}
    </div>
  )
}

function StaleBanner({ days }: { days: number }) {
  return (
    <div role="status" className="rounded-xl bg-[#fbefd5] px-3.5 py-2.5 text-[13px] leading-snug text-[#5c3b00]">
      Suggestions were last updated {days} {days === 1 ? 'day' : 'days'} ago and may be out of date.
      Purchases since then are not counted.
    </div>
  )
}

// ---------------------------------------------------------------------------
// The screen
// ---------------------------------------------------------------------------

export default function HomePage() {
  const { user } = useAuth()
  const suggestions = useSuggestions()
  const lists = useLists()

  // The moment this screen opened (read once, so renders stay predictable).
  const [now] = useState(() => Date.now())

  const view = homeView(
    { isPending: suggestions.isPending, error: suggestions.error, data: suggestions.data },
    now,
  )
  
  const myLists = lists.data ?? []
  const flow = useDismissFlow(myLists)
  const staleDays = view.kind === 'ready' || view.kind === 'learning' ? view.staleDays : null

  const subtitle =
    view.kind === 'ready' && staleDays === null
      ? `Estimates from what you bought before. Updated ${view.updated}.`
      : 'Estimates from what you bought before.'

  return (
    <main className="flex flex-col gap-5 px-5 pt-7">
      <header className="flex flex-col gap-1">
        <h1 className="text-[26px] font-bold tracking-tight">Home</h1>
        {view.kind !== 'offline' && view.kind !== 'empty' && (
          <p className="text-[13px] leading-snug text-muted">{subtitle}</p>
        )}
      </header>

      {/* ---- the six states ---- */}
      {view.kind === 'loading' && <LoadingState />}

      {view.kind === 'offline' && (
        <div className="flex flex-col items-start gap-3 pt-10">
          <h2 role="alert" className="text-xl font-bold">We can't load your home</h2>
          <p className="text-[15px] leading-relaxed text-muted">
            {view.reason === 'network'
              ? 'The server did not answer. Check your connection and try again.'
              : 'Something went wrong on our side. Try again in a moment.'}{' '}
            Nothing you saved was lost.
          </p>
          <button
            type="button"
            onClick={() => {
              void suggestions.refetch()
              void lists.refetch()
            }}
            className="h-12 rounded-xl bg-brand px-6 text-[15px] font-semibold text-white"
          >
            Try again
          </button>
        </div>
      )}

      {view.kind === 'empty' && (
        <div className="flex flex-col gap-2.5 rounded-2xl bg-brand-soft p-4">
          <h2 className="text-lg font-bold text-brand-dark">Nothing to estimate yet</h2>
          <p className="text-sm leading-relaxed text-[#33453b]">
            Add what you buy to a list and mark it purchased. After a couple of purchases of the same
            product, we can estimate when you will need it again.
          </p>
          <Link
            to={myLists[0] ? `/lists/${myLists[0].id}/add` : '/lists'}
            className="mt-1 flex h-12 items-center justify-center rounded-xl bg-brand text-[15px] font-semibold text-white"
          >
            Add your first item
          </Link>
        </div>
      )}

      {view.kind === 'learning' && (
        <>
          {view.staleDays !== null && <StaleBanner days={view.staleDays} />}
          <div className="flex flex-col gap-1 rounded-2xl bg-brand-soft px-4 py-3.5">
            <span className="text-[15px] font-semibold text-brand-dark">Still learning your routine</span>
            <span className="text-[13px] leading-relaxed text-[#33453b]">
              We need a few purchases of a product before we guess when you will need it. Keep marking
              items as purchased and estimates will appear here.
            </span>
          </div>
          <Learning items={view.groups.learning} />
        </>
      )}

      {view.kind === 'ready' && (
        <>
          {view.staleDays !== null && <StaleBanner days={view.staleDays} />}
          <Priorities groups={view.groups} lists={myLists} now={now} staleDays={view.staleDays} onDismiss={flow.open} />          {view.groups.learning.length > 0 && (
            <p className="text-xs leading-snug text-muted">
              {view.groups.learning.length} more {view.groups.learning.length === 1 ? 'product is' : 'products are'} still
              learning: not enough history for a date yet.
            </p>
          )}
        </>
      )}

      {/* ---- lists: a shortcut, after the needs. Hidden while offline. ---- */}
      {view.kind !== 'offline' && view.kind !== 'loading' && (
        <ListShortcuts lists={myLists} loading={lists.isPending} />
      )}

      {/* ---- empty state only: the household invitation ---- */}
      {view.kind === 'empty' && user !== null && user.household === null && (
        <div className="flex flex-col gap-1.5 rounded-2xl border border-line bg-card p-4">
          <span className="text-[15px] font-semibold">Shop with someone?</span>
          <span className="text-[13px] leading-relaxed text-[#455249]">
            Create a household to share one list. Your own list stays private.
          </span>
          <Link to="/household" className="flex min-h-11 items-center text-[15px] font-semibold text-brand">
            Create a household
          </Link>
        </div>
      )}
      {flow.ui}
    </main>
  )
}