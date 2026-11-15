/**
 * These tests protect the RULES of the Home screen: what counts as "needed
 * now", which of the six states is drawn, and how a card explains itself.
 */
import { describe, expect, it } from 'vitest'
import { ApiError } from '../../api/client'
import type { ShoppingListSummary, Suggestion, SuggestionsResponse } from '../../api/types'
import {
  MAX_NEEDED,
  MAX_UPCOMING,
  agoLabel,
  groupForHome,
  homeView,
  isNeededNow,
  reasonLine,
  staleDaysOf,
  strengthLine,
  targetList,
} from './home'

// A fixed "now" so no test depends on the real clock: 15 Nov 2026, noon.
const NOW = new Date(2026, 10, 15, 12, 0, 0).getTime()
const DAY = 86_400_000

function make(over: Partial<Suggestion>): Suggestion {
  return {
    scope_type: 'user',
    scope_id: 1,
    product_id: 1,
    product_name: 'Milk',
    last_purchase_date: null,
    typical_gap_days: null,
    expected_date: null,
    days_until: 3,
    status: 'due_soon',
    history_strength: 'moderate',
    gaps_used: 3,
    already_on_list: false,
    on_list_id: null,
    ...over,
  }
}

function response(suggestions: Suggestion[], over: Partial<SuggestionsResponse> = {}): SuggestionsResponse {
  return {
    generated_at: new Date(NOW).toISOString(),
    as_of_date: '2026-11-15',
    dataset_run_id: 'run',
    stale: false,
    suggestions,
    ...over,
  }
}

describe('isNeededNow', () => {
  it('is true for late items and for today', () => {
    expect(isNeededNow(make({ status: 'overdue', days_until: -2 }))).toBe(true)
    expect(isNeededNow(make({ status: 'due_soon', days_until: 0 }))).toBe(true)
  })
  it('is false for the future, and for a suggestion with no history', () => {
    expect(isNeededNow(make({ days_until: 1 }))).toBe(false)
    expect(isNeededNow(make({ status: 'unknown', days_until: null }))).toBe(false)
  })
})

describe('groupForHome', () => {
  it('puts the most overdue first', () => {
    const g = groupForHome([
      make({ product_id: 1, status: 'overdue', days_until: -1 }),
      make({ product_id: 2, status: 'overdue', days_until: -5 }),
    ])
    expect(g.needed.map((s) => s.product_id)).toEqual([2, 1])
  })

  it('keeps far-away suggestions (not_yet) off Home', () => {
    const g = groupForHome([make({ status: 'not_yet', days_until: 20 })])
    expect(g.needed).toHaveLength(0)
    expect(g.upcoming).toHaveLength(0)
  })

  it('separates the ones without history', () => {
    const g = groupForHome([make({ status: 'unknown', days_until: null })])
    expect(g.learning).toHaveLength(1)
    expect(g.needed).toHaveLength(0)
  })

  it('caps both groups and counts what did not fit', () => {
    const late = Array.from({ length: MAX_NEEDED + 2 }, (_, i) =>
      make({ product_id: i, status: 'overdue', days_until: -(i + 1) }),
    )
    const soon = Array.from({ length: MAX_UPCOMING + 1 }, (_, i) =>
      make({ product_id: 100 + i, status: 'due_soon', days_until: i + 1 }),
    )
    const g = groupForHome([...late, ...soon])
    expect(g.needed).toHaveLength(MAX_NEEDED)
    expect(g.upcoming).toHaveLength(MAX_UPCOMING)
    expect(g.hidden).toBe(3)
  })

  it('does not change the array it was given', () => {
    const input = [make({ product_id: 1, days_until: 2 }), make({ product_id: 2, days_until: 1 })]
    groupForHome(input)
    expect(input.map((s) => s.product_id)).toEqual([1, 2])
  })
})

describe('homeView: which of the six states', () => {
  it('loading while the first answer has not arrived', () => {
    expect(homeView({ isPending: true, error: null, data: undefined }, NOW).kind).toBe('loading')
  })

  it('offline (network) when the server cannot be reached', () => {
    const err = new ApiError(0, 'Cannot reach the server.')
    expect(homeView({ isPending: false, error: err, data: undefined }, NOW)).toEqual({ kind: 'offline', reason: 'network' })
  })

  it('offline (server) when the server answered with an error: the wording must not say it did not answer', () => {
    const err = new ApiError(500, 'boom')
    expect(homeView({ isPending: false, error: err, data: undefined }, NOW)).toEqual({ kind: 'offline', reason: 'server' })
  })

  it('503 (no suggestions file yet) is the calm empty state, not an error', () => {
    const err = new ApiError(503, 'not ready')
    expect(homeView({ isPending: false, error: err, data: undefined }, NOW).kind).toBe('empty')
  })

  it('empty when there is nothing to suggest', () => {
    expect(homeView({ isPending: false, error: null, data: response([]) }, NOW).kind).toBe('empty')
  })

  it('learning when every suggestion lacks history', () => {
    const data = response([make({ status: 'unknown', days_until: null })])
    expect(homeView({ isPending: false, error: null, data }, NOW).kind).toBe('learning')
  })

  it('ready when at least one suggestion has a date', () => {
    const data = response([make({}), make({ status: 'unknown', days_until: null })])
    expect(homeView({ isPending: false, error: null, data }, NOW).kind).toBe('ready')
  })

  it('reports how old the data is ONLY when the API says it is stale', () => {
    const old = new Date(NOW - 9 * DAY).toISOString()
    const fresh = homeView({ isPending: false, error: null, data: response([make({})]) }, NOW)
    const stale = homeView(
      { isPending: false, error: null, data: response([make({})], { generated_at: old, stale: true }) },
      NOW,
    )
    expect(fresh.kind === 'ready' && fresh.staleDays).toBe(null)
    expect(stale.kind === 'ready' && stale.staleDays).toBe(9)
  })
})

describe('wording of a card', () => {
  it('explains WHY: the usual rhythm and the last purchase', () => {
    const s = make({ typical_gap_days: 7, last_purchase_date: '2026-11-06' })
    expect(reasonLine(s, NOW)).toBe('Usually every ~7 days · last bought 9 days ago')
  })

  it('falls back to an estimated date, worded as an estimate', () => {
    expect(reasonLine(make({ expected_date: '2026-11-18' }), NOW)).toMatch(/^Likely needed around /)
  })

  it('says today / yesterday instead of 0 or 1 days ago', () => {
    expect(agoLabel(0)).toBe('today')
    expect(agoLabel(1)).toBe('yesterday')
    expect(agoLabel(4)).toBe('4 days ago')
  })

  it('shows history strength in words and the data age when stale, never a percentage', () => {
    const s = make({ history_strength: 'long' })
    expect(strengthLine(s, null)).toBe('Based on a long history')
    expect(strengthLine(s, 9)).toBe('Based on a long history · data up to 9 days ago')
    expect(strengthLine(s, 9)).not.toMatch(/%|confiden/i)
  })
})

describe('targetList', () => {
  const lists: ShoppingListSummary[] = [
    { id: 1, name: 'Mine', scope_type: 'user', scope_id: 5, can_manage: true },
    { id: 2, name: 'Home', scope_type: 'household', scope_id: 9, can_manage: true },
  ]
  it('sends a household rhythm to the household list and a personal one to the personal list', () => {
    expect(targetList(make({ scope_type: 'household' }), lists)?.id).toBe(2)
    expect(targetList(make({ scope_type: 'user' }), lists)?.id).toBe(1)
  })
  it('is undefined when the person has no such list yet', () => {
    expect(targetList(make({ scope_type: 'household' }), [lists[0]])).toBeUndefined()
  })
})
describe('staleDaysOf', () => {
  const stale = (flag: boolean, daysOld: number) => ({
    ...response([make({})]),
    stale: flag,
    generated_at: new Date(NOW - daysOld * DAY).toISOString(),
  })

  it('is null when the API says the file is fresh, however old the timestamp', () => {
    expect(staleDaysOf(stale(false, 9), NOW)).toBeNull()
  })

  it('is the age in whole days when the API says it is stale', () => {
    expect(staleDaysOf(stale(true, 5), NOW)).toBe(5)
  })
})