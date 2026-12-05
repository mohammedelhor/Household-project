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
 *
 * LANGUAGE: no sentence is written in this file. Every text comes from `t`
 * (i18n/messages.ts), so adding a language never touches this screen.
 */
import { useState } from 'react'
import { Link } from 'react-router-dom'
import type { ShoppingListSummary, Suggestion } from '../api/types'
import ScopeTag from '../components/ScopeTag'
import SuggestionAction from '../components/SuggestionAction'
import { useAuth } from '../features/auth/AuthContext'
import { shownName } from '../features/products/names'
import { useLists } from '../features/lists/api'
import { useSuggestions } from '../features/suggestions/api'
import { useDismissFlow } from '../features/suggestions/useDismissFlow'
import { statusClasses, statusLabel } from '../features/suggestions/format'
import { useLocale } from '../i18n/LocaleProvider'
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

function NeededCard({ s, lists, now, staleDays, onDismiss }: { s: Suggestion; lists: ShoppingListSummary[]; now: number; staleDays: number | null; onDismiss: (s: Suggestion) => void }) {
  // `t` = the texts of the current language; `locale` = which one (for dates)
  const { t, locale } = useLocale()
  return (
    <div className="flex items-center gap-3 border-b border-line px-4 py-3 last:border-b-0">
      <div className="flex flex-1 flex-col gap-0.5">
        <div className="flex items-center gap-2">
          <span className="text-base font-semibold">{shownName(s)}</span>
          <ScopeTag scope={s.scope_type} />
        </div>
        <span className="text-[13px] text-muted">{reasonLine(s, now, t, locale)}</span>
        <span className="text-xs text-muted">{strengthLine(s, staleDays, t)}</span>
      </div>
      <div className="flex flex-col items-end gap-1.5">
        <span className={`whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ${statusClasses(s.status)}`}>
          {statusLabel(s, t)}
        </span>
        <SuggestionAction s={s} lists={lists} />
        <button
          type="button"
          onClick={() => onDismiss(s)}
          className="flex min-h-11 items-center px-1 text-[13px] font-medium text-muted"
        >
          {t.suggestion.notNeeded}
        </button>
      </div>
    </div>
  )
}

function UpcomingRow({ s, lists }: { s: Suggestion; lists: ShoppingListSummary[] }) {
  const { t, locale } = useLocale()
  return (
    <div className="flex items-center gap-3 border-b border-line px-4 py-2.5 last:border-b-0">
      <div className="flex flex-1 flex-col gap-0.5">
        <div className="flex items-center gap-2">
          <span className="text-[15px] font-semibold">{shownName(s)}</span>
          <ScopeTag scope={s.scope_type} />
        </div>
        {s.expected_date !== null && (
          <span className="text-[13px] text-muted">{t.suggestion.likelyAround(formatDay(s.expected_date, locale))}</span>
        )}
      </div>
      {s.already_on_list && s.on_list_id !== null ? (
        <SuggestionAction s={s} lists={lists} />
      ) : (
        <span className={`whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ${statusClasses(s.status)}`}>
          {statusLabel(s, t)}
        </span>
      )}
    </div>
  )
}

/** Needed now + Coming up (the "ready" state, and also stale). */
function Priorities({ groups, lists, now, staleDays, onDismiss }: { groups: HomeGroups; lists: ShoppingListSummary[]; now: number; staleDays: number | null; onDismiss: (s: Suggestion) => void }) {
  const { t } = useLocale()
  return (
    <>
      {groups.needed.length > 0 && (
        <section aria-label={t.home.neededNow} className="flex flex-col gap-2">
          <Heading className="text-danger">{t.home.neededNow}</Heading>
          <div className="rounded-2xl border border-line bg-card">
            {groups.needed.map((s) => (
              <NeededCard key={suggestionKey(s)} s={s} lists={lists} now={now} staleDays={staleDays} onDismiss={onDismiss} />
            ))}
          </div>
        </section>
      )}

      {groups.upcoming.length > 0 && (
        <section aria-label={t.home.comingUp} className="flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <Heading>{t.home.comingUp}</Heading>
            <Link to="/suggestions" className="flex min-h-11 items-center text-sm font-semibold text-brand">
              {t.home.seeAll(groups.hidden)}
            </Link>
          </div>
          <div className="-mt-2 rounded-2xl border border-line bg-card">
            {groups.upcoming.map((s) => <UpcomingRow key={suggestionKey(s)} s={s} lists={lists} />)}
          </div>
        </section>
      )}

      {groups.needed.length === 0 && groups.upcoming.length === 0 && (
        <p className="rounded-2xl border border-line bg-card px-4 py-3.5 text-sm text-muted">
          {t.home.nothingSoon}
        </p>
      )}
    </>
  )
}

/** Products that do not have enough history for a date yet. */
function Learning({ items }: { items: Suggestion[] }) {
  const { t } = useLocale()
  if (items.length === 0) return null
  return (
    <section aria-label={t.home.notEnough} className="flex flex-col gap-2">
      <Heading>{t.home.notEnough}</Heading>
      <div className="rounded-2xl border border-line bg-card">
        {items.map((s) => (
          <div key={suggestionKey(s)} className="flex flex-col gap-0.5 border-b border-line px-4 py-3 last:border-b-0">
            <div className="flex items-center gap-2">
              <span className="text-base font-semibold">{shownName(s)}</span>
              <ScopeTag scope={s.scope_type} />
            </div>
            <span className="text-[13px] text-muted">
              {t.home.buyMore}
            </span>
          </div>
        ))}
      </div>
    </section>
  )
}

/** Shortcuts to the lists (the tools). The full screen is the Lists tab. */
function ListShortcuts({ lists, loading }: { lists: ShoppingListSummary[]; loading: boolean }) {
  const { t } = useLocale()
  return (
    <section aria-label={t.home.yourLists} className="flex flex-col gap-2">
      <Heading>{t.home.yourLists}</Heading>
      {loading && <p role="status" className="text-sm text-muted">{t.common.loading}</p>}
      {!loading && lists.length === 0 && (
        <Link to="/lists" className="rounded-2xl border border-line bg-card px-4 py-3.5 text-[15px] font-semibold text-brand">
          {t.home.createYourList}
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
                  {l.scope_type === 'household' ? t.home.householdList : t.home.onlyYou}
                </span>
              </div>
              {/* rtl:-scale-x-100 mirrors the arrow so it points the way people read */}
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="text-muted rtl:-scale-x-100"><path d="M9 6l6 6-6 6" /></svg>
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
  const { t } = useLocale()
  return (
    <div role="status" aria-label={t.home.loadingAria} className="flex flex-col gap-5">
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

// ---------------------------------------------------------------------------
// The screen
// ---------------------------------------------------------------------------

export default function HomePage() {
  const { t } = useLocale()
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

  // `homeView` returns a NUMBER (days since the update); the sentence is built
  // here, in the current language ("Updated 2 days ago" / "آخر تحديث منذ يومين").
  const subtitle =
    view.kind === 'ready' && staleDays === null
      ? t.home.estimatesUpdated(t.count.ago(view.updatedDays))
      : t.home.estimates

  return (
    <main className="flex flex-col gap-5 px-5 pt-7">
      <header className="flex flex-col gap-1">
        <h1 className="text-[26px] font-bold tracking-tight">{t.home.title}</h1>
        {view.kind !== 'offline' && view.kind !== 'empty' && (
          <p className="text-[13px] leading-snug text-muted">{subtitle}</p>
        )}
      </header>

      {/* ---- the six states ---- */}
      {view.kind === 'loading' && <LoadingState />}

      {view.kind === 'offline' && (
        <div className="flex flex-col items-start gap-3 pt-10">
          <h2 role="alert" className="text-xl font-bold">{t.home.cannotLoad}</h2>
          <p className="text-[15px] leading-relaxed text-muted">
            {view.reason === 'network'
              ? t.home.networkDown
              : t.home.serverError}{' '}
            {t.home.nothingLost}
          </p>
          <button
            type="button"
            onClick={() => {
              void suggestions.refetch()
              void lists.refetch()
            }}
            className="h-12 rounded-xl bg-brand px-6 text-[15px] font-semibold text-white"
          >
            {t.common.tryAgain}
          </button>
        </div>
      )}

      {view.kind === 'empty' && (
        <div className="flex flex-col gap-2.5 rounded-2xl bg-brand-soft p-4">
          <h2 className="text-lg font-bold text-brand-dark">{t.home.emptyTitle}</h2>
          <p className="text-sm leading-relaxed text-[#33453b]">
            {t.home.emptyBody}
          </p>
          <Link
            to={myLists[0] ? `/lists/${myLists[0].id}/add` : '/lists'}
            className="mt-1 flex h-12 items-center justify-center rounded-xl bg-brand text-[15px] font-semibold text-white"
          >
            {t.home.addFirst}
          </Link>
        </div>
      )}

      {view.kind === 'learning' && (
        <>
          {view.staleDays !== null && <StaleBanner days={view.staleDays} />}
          <div className="flex flex-col gap-1 rounded-2xl bg-brand-soft px-4 py-3.5">
            <span className="text-[15px] font-semibold text-brand-dark">{t.home.learningTitle}</span>
            <span className="text-[13px] leading-relaxed text-[#33453b]">
              {t.home.learningBody}
            </span>
          </div>
          <Learning items={view.groups.learning} />
        </>
      )}

      {view.kind === 'ready' && (
        <>
          {view.staleDays !== null && <StaleBanner days={view.staleDays} />}
          <Priorities groups={view.groups} lists={myLists} now={now} staleDays={view.staleDays} onDismiss={flow.open} />
          {view.groups.learning.length > 0 && (
            <p className="text-xs leading-snug text-muted">
              {t.home.stillLearning(view.groups.learning.length)}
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
          <span className="text-[15px] font-semibold">{t.home.inviteTitle}</span>
          <span className="text-[13px] leading-relaxed text-[#455249]">
            {t.home.inviteBody}
          </span>
          <Link to="/household" className="flex min-h-11 items-center text-[15px] font-semibold text-brand">
            {t.home.createHousehold}
          </Link>
        </div>
      )}

      {flow.ui}
    </main>
  )
}

function StaleBanner({ days }: { days: number }) {
  const { t } = useLocale()
  return (
    <div role="status" className="rounded-xl bg-[#fbefd5] px-3.5 py-2.5 text-[13px] leading-snug text-[#5c3b00]">
      {t.home.staleBanner(days)}
    </div>
  )
}