/**
 * The LOGIC of the Home screen, kept apart from the screen itself.
 *
 * WHY A SEPARATE FILE: Home must answer three questions (what might I need?
 * when? what should I do?), and WHICH answer to show depends on rules
 * (what counts as "needed now", which of the six states we are in). Rules
 * written inside a React screen can only be tested by clicking around; rules
 * written as plain functions are tested in milliseconds (home.test.ts), and
 * the screen just draws what they return.
 *
 * Wording rules (docs/UI_CONTRACT.md) still apply: dates are estimates, and
 * history_strength is never shown as a percentage.
 */
import { ApiError } from '../../api/client'
import type { ShoppingListSummary, Suggestion, SuggestionsResponse } from '../../api/types'
import { intlLocale, type Locale } from '../../i18n/locale'
import { MESSAGES, type Messages } from '../../i18n/messages'
import { historyHint } from './format'

const DAY_MS = 86_400_000

/** Home is a SHORT list of priorities; the full list is the Suggestions tab. */
export const MAX_NEEDED = 4
export const MAX_UPCOMING = 3

// ---------------------------------------------------------------------------
// Dates
// ---------------------------------------------------------------------------

/** "2026-11-12" -> "12 Nov". Parsed as a LOCAL date on purpose: `new Date("2026-11-12")`
 *  is read as UTC midnight and can show the previous day in some time zones. */
export function formatDay(isoDate: string, locale: Locale = 'en'): string {
  const [y, m, d] = isoDate.split('-').map(Number)
  return new Date(y, m - 1, d).toLocaleDateString(intlLocale(locale), { day: 'numeric', month: 'short' })
}

/** Whole days between a "YYYY-MM-DD" day and `now` (>= 0). Math.round absorbs
 *  the 23/25-hour days around a daylight-saving change. */
export function daysSinceDay(isoDate: string, now: number): number {
  const [y, m, d] = isoDate.split('-').map(Number)
  const then = new Date(y, m - 1, d).getTime()
  const today = new Date(now)
  const todayStart = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime()
  return Math.max(0, Math.round((todayStart - then) / DAY_MS))
}

/** "today" | "yesterday" | "N days ago" (worded by the current language) */
export function agoLabel(days: number, t: Messages = MESSAGES.en): string {
  return t.count.ago(days)
}

/** How many whole days ago the suggestions file was built. */
export function daysSinceTimestamp(isoTimestamp: string, now: number): number {
  return Math.max(0, Math.floor((now - new Date(isoTimestamp).getTime()) / DAY_MS))
}

// ---------------------------------------------------------------------------
// Which suggestions go where
// ---------------------------------------------------------------------------

/** Most urgent first (most negative days_until first). Never mutates the input. */
function byUrgency(a: Suggestion, b: Suggestion): number {
  return (a.days_until ?? Number.MAX_SAFE_INTEGER) - (b.days_until ?? Number.MAX_SAFE_INTEGER)
}

/** "Needed now" = already late, or expected today. A suggestion without
 *  history (status 'unknown') has no date, so it can never be "needed". */
export function isNeededNow(s: Suggestion): boolean {
  return s.status !== 'unknown' && s.days_until !== null && s.days_until <= 0
}

export interface HomeGroups {
  /** late or due today, most urgent first, capped at MAX_NEEDED */
  needed: Suggestion[]
  /** due soon (not yet needed), nearest first, capped at MAX_UPCOMING */
  upcoming: Suggestion[]
  /** no usable history yet: no date, no urgency */
  learning: Suggestion[]
  /** how many urgent/soon suggestions did not fit, for the "See all" link */
  hidden: number
}

/** `status === 'not_yet'` (far away) deliberately stays off Home: it lives
 *  under "Later" in the Suggestions tab. */
export function groupForHome(all: Suggestion[]): HomeGroups {
  const dated = all.filter((s) => s.status !== 'unknown')
  const needed = dated.filter(isNeededNow).sort(byUrgency)
  const upcoming = dated.filter((s) => !isNeededNow(s) && s.status === 'due_soon').sort(byUrgency)
  const learning = all.filter((s) => s.status === 'unknown')

  return {
    needed: needed.slice(0, MAX_NEEDED),
    upcoming: upcoming.slice(0, MAX_UPCOMING),
    learning,
    hidden:
      Math.max(0, needed.length - MAX_NEEDED) + Math.max(0, upcoming.length - MAX_UPCOMING),
  }
}

// ---------------------------------------------------------------------------
// The six states of the screen
// ---------------------------------------------------------------------------

export type HomeView =
  | { kind: 'loading' }
  /** the server did not answer (or failed): show "try again" */
  | { kind: 'offline'; reason: 'network' | 'server' }
  /** nothing to suggest at all (new user, or the suggestions file does not exist yet) */
  | { kind: 'empty' }
  /** there are suggestions, but none has enough history to give a date */
  | { kind: 'learning'; groups: HomeGroups; staleDays: number | null }
  /** `updatedDays`: how many days ago the file was built (the screen words it in the current language) */
  | { kind: 'ready'; groups: HomeGroups; staleDays: number | null; updatedDays: number }

interface HomeInput {
  isPending: boolean
  error: unknown
  data: SuggestionsResponse | undefined
}
/** How old the suggestions file is, but ONLY when the API says it is stale.
 *  Home and the Suggestions tab both use this, so they never disagree about when to warn. */
export function staleDaysOf(data: SuggestionsResponse, now: number): number | null {
  return data.stale ? daysSinceTimestamp(data.generated_at, now) : null
}
/**
 * Decide which of the six states to draw.
 * `staleDays` is a number ONLY when the API says the file is stale: that is
 * what turns the warning banner on.
 */
export function homeView(input: HomeInput, now: number): HomeView {
  if (input.error) {
    // 503 = "the suggestions file has not been built yet": a normal, empty
    // state for a new installation, not a failure.
    if (input.error instanceof ApiError && input.error.status === 503) return { kind: 'empty' }
    // status 0 = the request never got an answer; anything else = the server answered with an error
    return { kind: 'offline', reason: input.error instanceof ApiError && input.error.status === 0 ? 'network' : 'server' }
  }
  if (input.isPending || input.data === undefined) return { kind: 'loading' }

  const { data } = input
  if (data.suggestions.length === 0) return { kind: 'empty' }

  const groups = groupForHome(data.suggestions)
  const age = daysSinceTimestamp(data.generated_at, now)
  const staleDays = staleDaysOf(data, now)

  if (groups.needed.length === 0 && groups.upcoming.length === 0 && groups.learning.length === data.suggestions.length) {
    return { kind: 'learning', groups, staleDays }
  }
  return { kind: 'ready', groups, staleDays, updatedDays: age }
}

// ---------------------------------------------------------------------------
// Wording of one card
// ---------------------------------------------------------------------------

/** The sentence under a product name: WHY it is on the screen. */
export function reasonLine(
  s: Suggestion,
  now: number,
  t: Messages = MESSAGES.en,
  locale: Locale = 'en',
): string {
  if (s.typical_gap_days !== null && s.last_purchase_date !== null) {
    return t.suggestion.usuallyEvery(s.typical_gap_days, agoLabel(daysSinceDay(s.last_purchase_date, now), t))
  }
  if (s.expected_date !== null) return t.suggestion.likelyAround(formatDay(s.expected_date, locale))
  return ''
}

/** The quiet line below the reason: how much history, and (when stale) how old the data is. */
export function strengthLine(s: Suggestion, staleDays: number | null, t: Messages = MESSAGES.en): string {
  const base = historyHint(s.history_strength, t)
  return staleDays === null ? base : `${base} · ${t.suggestion.dataUpTo(staleDays)}`
}

/** The list a suggestion is added to: the household's list for a household
 *  rhythm, the person's own list for a personal one. */
export function targetList(s: Suggestion, lists: ShoppingListSummary[]): ShoppingListSummary | undefined {
  return lists.find((l) => l.scope_type === s.scope_type)
}