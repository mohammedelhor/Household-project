/**
 * The LOGIC of "Not needed", kept apart from the screens (like home.ts), so it
 * can be unit-tested in milliseconds: which choices are offered, what request
 * each one sends, and what the person is told afterwards.
 *
 * WORDING (docs/UI_CONTRACT.md spirit): plain and honest. "Not right now" says
 * exactly how long it hides; "bought it elsewhere" says it counts as a purchase.
 */
import type {
  FeedbackAction,
  FeedbackRequest,
  HiddenSuggestion,
  ShoppingListSummary,
  Suggestion,
} from '../../api/types'
import { type Locale } from '../../i18n/locale'
import { MESSAGES, type Messages } from '../../i18n/messages'
import { formatDay, targetList } from './home'

/** The same number the backend uses (SNOOZE_DAYS in services/suggestion_feedback.py). */
export const SNOOZE_DAYS = 7

export interface FeedbackOption {
  action: 'snooze' | 'bought_elsewhere' | 'never'
  title: string
  hint: string
  /** the "never" choice is drawn in the warning colour */
  danger: boolean
}

/** The choices offered for one suggestion.
 *  "Bought elsewhere" records a REAL purchase, and a purchase needs a list to
 *  live on, so it is offered only when this scope has one. */
export function feedbackOptions(
  s: Suggestion,
  lists: ShoppingListSummary[],
  t: Messages = MESSAGES.en,
): FeedbackOption[] {
  const options: FeedbackOption[] = [
    {
      action: 'snooze',
      title: t.feedback.snoozeTitle,
      hint: t.feedback.snoozeHint(SNOOZE_DAYS),
      danger: false,
    },
  ]
  if (targetList(s, lists) !== undefined) {
    options.push({
      action: 'bought_elsewhere',
      title: t.feedback.elsewhereTitle,
      hint: t.feedback.elsewhereHint,
      danger: false,
    })
  }
  options.push({
    action: 'never',
    title: t.feedback.neverTitle,
    hint: t.feedback.neverHint,
    danger: true,
  })
  return options
}

/** The body of POST /suggestions/feedback for one choice. */
export function feedbackRequest(
  s: Suggestion,
  action: FeedbackAction,
  lists: ShoppingListSummary[],
): FeedbackRequest {
  const base = {
    scope_type: s.scope_type,
    scope_id: s.scope_id,
    product_id: s.product_id,
    action,
  }
  if (action !== 'bought_elsewhere') return base
  const list = targetList(s, lists)
  if (list === undefined) throw new Error('There is no list for this suggestion to record the purchase on.')
  return { ...base, list_id: list.id }
}

/** What the person is told after answering. */
export function confirmation(
  action: FeedbackAction,
  productName: string,
  t: Messages = MESSAGES.en,
): string {
  switch (action) {
    case 'snooze':
      return t.feedback.snoozed(productName, SNOOZE_DAYS)
    case 'never':
      return t.feedback.never(productName)
    case 'bought_elsewhere':
      return t.feedback.elsewhere(productName)
    case 'resume':
      return t.feedback.resumed(productName)
  }
}

/** Hiding can be undone with one tap ("resume"). A recorded purchase cannot
 *  (it is history), so "bought elsewhere" offers no Undo. */
export function canUndo(action: FeedbackAction): boolean {
  return action === 'snooze' || action === 'never'
}

/** "2026-11-19T12:00:00Z" -> "2026-11-19" in the person's own time zone. */
function localIsoDate(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

/** One line under a switched-off product: until when, or "until you turn it on". */
export function hiddenLabel(
  h: HiddenSuggestion,
  t: Messages = MESSAGES.en,
  locale: Locale = 'en',
): string {
  if (h.action === 'snoozed' && h.snooze_until !== null) {
    return t.suggestion.hiddenUntil(formatDay(localIsoDate(new Date(h.snooze_until)), locale))
  }
  return t.suggestion.switchedOff
}
