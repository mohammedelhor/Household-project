/**
 * Suggestions: what the household / you will LIKELY need soon.
 * Wording rules come from docs/UI_CONTRACT.md:
 *  - these are estimates ("likely needed around ..."), never "will run out";
 *  - history_strength is a quiet hint about how much history exists, never a
 *    percentage, a score or "confidence";
 *  - a suggestion with no usable history shows no date and no urgency colour.
 *
 * LANGUAGE: every sentence comes from `t` (i18n/messages.ts); none is written here.
 */
import { useState } from 'react'
import { ApiError } from '../api/client'
import type { ShoppingListSummary, Suggestion } from '../api/types'
import ScopeTag from '../components/ScopeTag'
import SuggestionAction from '../components/SuggestionAction'
import { useLists } from '../features/lists/api'
import { shownName } from '../features/products/names'
import { useSuggestions } from '../features/suggestions/api'
import { formatDay, staleDaysOf } from '../features/suggestions/home'
import { hiddenLabel } from '../features/suggestions/feedback'
import { useAnswerSuggestion, useHiddenSuggestions } from '../features/suggestions/feedbackApi'
import { historyHint, statusClasses, statusLabel } from '../features/suggestions/format'
import { useDismissFlow } from '../features/suggestions/useDismissFlow'
import { useLocale } from '../i18n/LocaleProvider'

function SuggestionCard({
  s,
  lists,
  onDismiss,
}: {
  s: Suggestion
  lists: ShoppingListSummary[]
  onDismiss: (s: Suggestion) => void
}) {
  // `locale` is needed too: dates use the language's own month names
  const { t, locale } = useLocale()
  const hasDate = s.status !== 'unknown' && s.expected_date !== null

  return (
    <div className="flex items-center gap-3 border-b border-line px-4 py-3.5 last:border-b-0">
      <div className="flex flex-1 flex-col gap-1">
        <span className="text-base font-semibold">{shownName(s)}</span>
        {hasDate && (
          <span className="text-[13px] text-muted">
            {t.suggestion.likelyAround(formatDay(s.expected_date!, locale))}
            {s.typical_gap_days !== null && ` · ${t.suggestion.usuallyEveryShort(s.typical_gap_days)}`}
          </span>
        )}
        <span className="text-xs text-muted">
          {historyHint(s.history_strength, t)} · {s.scope_type === 'household' ? t.suggestion.scopeHousehold : t.suggestion.scopeYou}
        </span>
      </div>

      <div className="flex flex-col items-end gap-2">
        {hasDate && (
          <span className={`whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ${statusClasses(s.status)}`}>
            {statusLabel(s, t)}
          </span>
        )}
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

function Group({
  title,
  titleClass,
  items,
  lists,
  onDismiss,
}: {
  title: string
  titleClass: string
  items: Suggestion[]
  lists: ShoppingListSummary[]
  onDismiss: (s: Suggestion) => void
}) {
  if (items.length === 0) return null
  return (
    <section aria-label={title} className="flex flex-col gap-2">
      <h2 className={`text-[13px] font-semibold uppercase tracking-wider ${titleClass}`}>{title}</h2>
      <div className="rounded-2xl border border-line bg-card">
        {items.map((s) => (
          <SuggestionCard key={`${s.scope_type}-${s.scope_id}-${s.product_id}`} s={s} lists={lists} onDismiss={onDismiss} />
        ))}
      </div>
    </section>
  )
}

/** Products the person switched off, with a way to turn them back on.
 *  Without this, "Stop suggesting this" would be a trap with no way out. */
function SwitchedOff() {
  const { t, locale } = useLocale()
  const hidden = useHiddenSuggestions()
  const answer = useAnswerSuggestion()
  const items = hidden.data ?? []
  if (items.length === 0) return null
  return (
    <section aria-label={t.suggestion.switchedOff} className="flex flex-col gap-2">
      <h2 className="text-[13px] font-semibold uppercase tracking-wider text-muted">{t.suggestion.switchedOff}</h2>
      <div className="rounded-2xl border border-line bg-card">
        {items.map((h) => (
          <div
            key={`${h.scope_type}-${h.scope_id}-${h.product_id}`}
            className="flex items-center gap-3 border-b border-line px-4 py-2.5 last:border-b-0"
          >
            <div className="flex flex-1 flex-col gap-0.5">
              <div className="flex items-center gap-2">
                <span className="text-[15px] font-semibold">{shownName(h)}</span>
                <ScopeTag scope={h.scope_type} />
              </div>
              <span className="text-[13px] text-muted">{hiddenLabel(h, t, locale)}</span>
            </div>
            <button
              type="button"
              disabled={answer.isPending}
              onClick={() =>
                answer.mutate({
                  scope_type: h.scope_type,
                  scope_id: h.scope_id,
                  product_id: h.product_id,
                  action: 'resume',
                })
              }
              className="min-h-11 px-1 text-sm font-semibold text-brand disabled:opacity-60"
            >
              {t.suggestion.turnOn}
            </button>
          </div>
        ))}
      </div>
    </section>
  )
}

export default function SuggestionsPage() {
  const { t } = useLocale()
  const suggestions = useSuggestions()
  const lists = useLists()

  // the moment this screen opened (read once, so renders stay predictable)
  const [openedAt] = useState(() => Date.now())

  const all = suggestions.data?.suggestions ?? []
  const myLists = lists.data ?? []
  const flow = useDismissFlow(myLists)

  // null unless the API says the file is stale (same rule as Home)
  const staleDays = suggestions.data ? staleDaysOf(suggestions.data, openedAt) : null

  return (
    <main className="flex flex-col gap-5 px-5 pt-7">
      <header className="flex flex-col gap-1">
        <h1 className="text-2xl font-bold tracking-tight">{t.suggestions.title}</h1>
        <p className="text-sm leading-snug text-muted">
          {t.suggestions.intro}
        </p>
      </header>

      {suggestions.isPending && <p role="status" className="text-muted">{t.common.loading}</p>}

      {suggestions.isError && (
        <p className="rounded-xl bg-card px-4 py-3 text-sm text-muted">
          {suggestions.error instanceof ApiError && suggestions.error.status === 503
            ? t.suggestions.unavailable
            : t.suggestions.loadFailed}
        </p>
      )}

      {staleDays !== null && (
        <div role="status" className="rounded-xl bg-[#fbefd5] px-3.5 py-2.5 text-[13px] leading-snug text-[#5c3b00]">
          {t.suggestions.stale(staleDays)}
        </div>
      )}

      {suggestions.isSuccess && all.length === 0 && (
        <p className="text-muted">
          {t.suggestions.empty}
        </p>
      )}

      <Group title={t.suggestions.overdue} titleClass="text-danger" lists={myLists} onDismiss={flow.open}
        items={all.filter((s) => s.status === 'overdue')} />
      <Group title={t.suggestions.dueSoon} titleClass="text-[#7a4e00]" lists={myLists} onDismiss={flow.open}
        items={all.filter((s) => s.status === 'due_soon')} />
      <Group title={t.suggestions.later} titleClass="text-muted" lists={myLists} onDismiss={flow.open}
        items={all.filter((s) => s.status === 'not_yet')} />
      <Group title={t.suggestions.unknown} titleClass="text-muted" lists={myLists} onDismiss={flow.open}
        items={all.filter((s) => s.status === 'unknown')} />

      <SwitchedOff />
      {flow.ui}
    </main>
  )
}
