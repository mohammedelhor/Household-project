/**
 * Turn an API failure on the account screen into a sentence a person can act on.
 *
 * Kept as a plain function (no React) so it can be unit-tested.
 *
 * WHY STATUS CODES, NOT THE SERVER'S TEXT: the screen decides the wording
 * (UI contract). The two statuses that matter here:
 *   403 = the password typed to CONFIRM the action was wrong. The person is
 *         still signed in (the client does NOT sign out on 403, only on 401).
 *   409 = (delete only) you own a household that still has other members.
 */
import { ApiError } from '../../api/client'
import { errorText } from '../../i18n/errors'
import type { Locale } from '../../i18n/locale'
import { MESSAGES, type Messages } from '../../i18n/messages'

export type AccountAction = 'change-password' | 'delete-account'

export function accountErrorMessage(
  action: AccountAction,
  error: unknown,
  t: Messages = MESSAGES.en,
  locale: Locale = 'en',
): string {
  if (!(error instanceof ApiError)) return t.common.somethingWrong

  if (error.status === 403) {
    return action === 'change-password' ? t.account.wrongCurrent : t.account.wrongDeleteConfirm
  }
  if (error.status === 409 && action === 'delete-account') {
    return t.account.ownsHousehold
  }
  // 422 and network errors: English keeps the API's own sentence, Arabic
  // gets one chosen by status (see i18n/errors.ts).
  return errorText(error, t, locale)
}

/** Client-side check BEFORE calling the API, so the common slip is instant. */
export function newPasswordProblem(
  current: string,
  next: string,
  again: string,
  t: Messages = MESSAGES.en,
): string | null {
  if (next.length < 12) return t.account.tooShort
  if (next === current) return t.account.mustDiffer
  if (next !== again) return t.account.mismatch
  return null
}
