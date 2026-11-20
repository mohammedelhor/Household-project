/**
 * Text for a failed API call, in the person's language.
 *
 * WHY NOT JUST `error.message`: the server writes its explanations in English.
 * In English the app keeps showing them (they are specific: "email already
 * registered"). In Arabic the app chooses a sentence from the HTTP STATUS
 * instead, so an Arabic reader never meets an English sentence. Specific
 * server messages in Arabic need stable error CODES from the API (a later task).
 *
 * Plain functions, no React, so they are unit-tested (errors.test.ts).
 */
import { ApiError } from '../api/client'
import type { Locale } from './locale'
import { MESSAGES, type Messages } from './messages'

export function errorText(
  error: unknown,
  t: Messages = MESSAGES.en,
  locale: Locale = 'en',
): string {
  if (!(error instanceof ApiError)) return t.common.somethingWrong
  return locale === 'en' ? error.message : t.errors.status(error.status)
}

/** "kg" -> "كغ" (short, for rows and paper); unknown units are shown as stored. */
export function unitLabel(unit: string, t: Messages = MESSAGES.en): string {
  return t.units.short[unit] ?? unit
}

/** The aisle name in the person's language; unknown categories are shown as stored. */
export function categoryLabel(category: string, t: Messages = MESSAGES.en): string {
  return t.categories.names[category] ?? category
}
