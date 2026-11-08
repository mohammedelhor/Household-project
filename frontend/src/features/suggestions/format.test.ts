/**
 * هذه الاختبارات تحمي قواعد الصياغة في docs/UI_CONTRACT.md:
 *  - العنصر المتأخر يقول "N days late"، لا رقماً سالباً؛
 *  - history_strength تلميح هادئ: لا نسبة مئوية ولا "ثقة".
 */
import { describe, expect, it } from 'vitest'
import type { HistoryStrength, Suggestion } from '../../api/types'
import { historyHint, statusClasses, statusLabel } from './format'

/** اقتراح بالحقول التي تهم هذه الاختبارات فقط. */
function make(over: Partial<Suggestion>): Suggestion {
  return {
    scope_type: 'user',
    scope_id: 1,
    product_id: 1,
    product_name: 'Milk',
    last_purchase_date: null,
    typical_gap_days: null,
    expected_date: null,
    days_until: null,
    status: 'not_yet',
    history_strength: 'short',
    gaps_used: 1,
    already_on_list: false,
    on_list_id: null,
    ...over,
  }
}

describe('statusLabel', () => {
  it('says how many days late, never a negative number', () => {
    expect(statusLabel(make({ status: 'overdue', days_until: -2 }))).toBe('2 days late')
    expect(statusLabel(make({ status: 'overdue', days_until: -1 }))).toBe('1 day late')
    expect(statusLabel(make({ status: 'overdue', days_until: -5 }))).not.toContain('-')
  })

  it('says Today on the expected day', () => {
    expect(statusLabel(make({ status: 'due_soon', days_until: 0 }))).toBe('Today')
  })

  it('says In N days for the future, with the right plural', () => {
    expect(statusLabel(make({ status: 'due_soon', days_until: 1 }))).toBe('In 1 day')
    expect(statusLabel(make({ status: 'not_yet', days_until: 12 }))).toBe('In 12 days')
  })

  it('shows no date for a suggestion without history', () => {
    expect(statusLabel(make({ status: 'unknown', days_until: null }))).toBe('Not enough history')
  })
})

describe('historyHint', () => {
  const tiers: HistoryStrength[] = ['none', 'short', 'moderate', 'long']

  it('is a plain sentence about how much history there is', () => {
    expect(historyHint('long')).toBe('Based on a long history')
    expect(historyHint('moderate')).toBe('Based on a moderate history')
    expect(historyHint('short')).toBe('Based on a short history')
    expect(historyHint('none')).toBe('Not enough history yet')
  })

  it('never presents history as a percentage or as confidence', () => {
    for (const tier of tiers) {
      const text = historyHint(tier).toLowerCase()
      expect(text).not.toMatch(/%|confiden|accura|probab|score|certain/)
    }
  })
})

describe('statusClasses', () => {
  it('colours overdue differently from the rest, and unknown stays neutral', () => {
    expect(statusClasses('overdue')).not.toBe(statusClasses('due_soon'))
    expect(statusClasses('unknown')).toBe(statusClasses('not_yet'))
  })
})