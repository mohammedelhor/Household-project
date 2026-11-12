import { describe, expect, it } from 'vitest'
import type { HiddenSuggestion, ShoppingListSummary, Suggestion } from '../../api/types'
import {
  canUndo,
  confirmation,
  feedbackOptions,
  feedbackRequest,
  hiddenLabel,
  SNOOZE_DAYS,
} from './feedback'

const suggestion: Suggestion = {
  scope_type: 'household',
  scope_id: 7,
  product_id: 3,
  product_name: 'Milk',
  last_purchase_date: '2026-11-01',
  typical_gap_days: 7,
  expected_date: '2026-11-08',
  days_until: -2,
  status: 'overdue',
  history_strength: 'long',
  gaps_used: 8,
  already_on_list: false,
  on_list_id: null,
}

const householdList: ShoppingListSummary = {
  id: 11, name: 'Home', scope_type: 'household', scope_id: 7, can_manage: true,
}
const personalList: ShoppingListSummary = {
  id: 12, name: 'Mine', scope_type: 'user', scope_id: 1, can_manage: true,
}

describe('feedbackOptions', () => {
  it('offers all three choices when the scope has a list', () => {
    const got = feedbackOptions(suggestion, [householdList])
    expect(got.map((o) => o.action)).toEqual(['snooze', 'bought_elsewhere', 'never'])
  })

  it('does not offer "bought elsewhere" without a list of that scope (a purchase needs a list)', () => {
    // only a PERSONAL list exists, but the suggestion is the household's
    const got = feedbackOptions(suggestion, [personalList])
    expect(got.map((o) => o.action)).toEqual(['snooze', 'never'])
  })

  it('says how long "not right now" hides, and warns on "never"', () => {
    const got = feedbackOptions(suggestion, [householdList])
    expect(got[0].hint).toContain(`${SNOOZE_DAYS} days`)
    expect(got.filter((o) => o.danger).map((o) => o.action)).toEqual(['never'])
  })
})

describe('feedbackRequest', () => {
  it('copies the scope and product', () => {
    expect(feedbackRequest(suggestion, 'snooze', [householdList])).toEqual({
      scope_type: 'household', scope_id: 7, product_id: 3, action: 'snooze',
    })
  })

  it('adds the list of the SAME scope for a purchase', () => {
    // a personal list comes first, but the household's must be chosen
    const got = feedbackRequest(suggestion, 'bought_elsewhere', [personalList, householdList])
    expect(got.list_id).toBe(11)
  })

  it('refuses a purchase when there is no list for the scope', () => {
    expect(() => feedbackRequest(suggestion, 'bought_elsewhere', [personalList])).toThrow()
  })
})

describe('messages', () => {
  it('tells the person what happened', () => {
    expect(confirmation('snooze', 'Milk')).toBe('Milk hidden for 7 days')
    expect(confirmation('never', 'Milk')).toBe('We will stop suggesting Milk')
    expect(confirmation('bought_elsewhere', 'Milk')).toBe('Milk recorded as bought today')
    expect(confirmation('resume', 'Milk')).toBe('Milk will be suggested again')
  })

  it('offers Undo for hiding but not for a recorded purchase', () => {
    expect(canUndo('snooze')).toBe(true)
    expect(canUndo('never')).toBe(true)
    expect(canUndo('bought_elsewhere')).toBe(false)
  })
})

describe('hiddenLabel', () => {
  const base: HiddenSuggestion = {
    scope_type: 'user', scope_id: 1, product_id: 3, product_name: 'Milk',
    action: 'snoozed', snooze_until: '2026-11-19T12:00:00Z',
  }

  it('shows the day a snooze ends', () => {
    expect(hiddenLabel(base)).toBe('Hidden until 19 Nov')
  })

  it('says "Switched off" for never', () => {
    expect(hiddenLabel({ ...base, action: 'never', snooze_until: null })).toBe('Switched off')
  })
})