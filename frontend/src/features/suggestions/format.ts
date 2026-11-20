/**
 * How a suggestion is WORDED. One place, so every screen says it the same way.
 * Rules from docs/UI_CONTRACT.md:
 *  - dates are estimates ("likely", never "will run out");
 *  - history_strength is a quiet hint about how much history exists, never a
 *    percentage, score, stars or "confidence".
 */
import type { HistoryStrength, Suggestion } from '../../api/types'
import { MESSAGES, type Messages } from '../../i18n/messages'

// WHY `t` IS THE LAST ARGUMENT AND DEFAULTS TO ENGLISH:
// these are plain functions (no React), so they cannot call useLocale().
// The screen passes the texts of the current language; the default keeps every
// older caller and every older test working exactly as before.

/** The text of the coloured pill: "2 days late", "In 3 days", "Today"... */
export function statusLabel(s: Suggestion, t: Messages = MESSAGES.en): string {
  const days = s.days_until
  if (s.status === 'unknown' || days === null) return t.suggestion.notEnoughHistory
  // the wording (and Arabic number rules) live in messages.ts, not here
  if (days < 0) return t.suggestion.late(Math.abs(days))
  if (days === 0) return t.suggestion.today
  return t.suggestion.inDays(days)
}

/** Pill colours by status. The WORDS carry the meaning; colour only helps. */
export function statusClasses(status: Suggestion['status']): string {
  switch (status) {
    case 'overdue':
      return 'bg-danger-soft text-danger'
    case 'due_soon':
      return 'bg-[#fbefd5] text-[#7a4e00]'
    default:
      return 'bg-[#ecEae3] text-[#455249]'
  }
}

/** The quiet hint under a suggestion. */
export function historyHint(strength: HistoryStrength, t: Messages = MESSAGES.en): string {
  switch (strength) {
    case 'long':
      return t.suggestion.history.long
    case 'moderate':
      return t.suggestion.history.moderate
    case 'short':
      return t.suggestion.history.short
    default:
      return t.suggestion.history.none
  }
}