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

export type AccountAction = 'change-password' | 'delete-account'

export function accountErrorMessage(action: AccountAction, error: unknown): string {
  if (!(error instanceof ApiError)) return 'Something went wrong.'

  if (error.status === 403) {
    return action === 'change-password'
      ? 'Your current password is not correct.'
      : 'That password is not correct. Your account was not deleted.'
  }
  if (error.status === 409 && action === 'delete-account') {
    return 'You own a household that still has other members. Open Household and transfer ownership first, then try again.'
  }
  // 422 (for example "new password must be different") and network errors
  // already carry a readable message from the API client.
  return error.message
}

/** Client-side check BEFORE calling the API, so the common slip is instant. */
export function newPasswordProblem(current: string, next: string, again: string): string | null {
  if (next.length < 12) return 'The new password needs at least 12 characters.'
  if (next === current) return 'The new password must be different from the current one.'
  if (next !== again) return 'The two new passwords do not match.'
  return null
}