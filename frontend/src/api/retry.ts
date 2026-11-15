/**
 * When should a failed READ be tried again automatically?
 *
 * WHY: React Query's default is 3 retries with growing waits (about 7 seconds
 * in total). A person staring at "Loading..." for 7 seconds before seeing an
 * error is worse than one quick retry and then a "Try again" button.
 *
 * Rules:
 *  - A 4xx answer (not found, forbidden, invalid) will give the SAME answer
 *    again: retrying is pointless, show it at once.
 *  - Anything else (no network = status 0, or a 5xx hiccup): retry ONCE.
 */
import { ApiError } from './client'

export function shouldRetry(failureCount: number, error: unknown): boolean {
  if (error instanceof ApiError && error.status >= 400 && error.status < 500) return false
  return failureCount < 1
}