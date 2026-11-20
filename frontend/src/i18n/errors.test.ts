import { describe, expect, it } from 'vitest'
import { ApiError } from '../api/client'
import { accountErrorMessage } from '../features/account/messages'
import { groupedLines } from '../features/lists/print'
import { confirmation, feedbackOptions } from '../features/suggestions/feedback'
import { statusLabel } from '../features/suggestions/format'
import { categoryLabel, errorText, unitLabel } from './errors'
import { MESSAGES } from './messages'

const ar = MESSAGES.ar

describe('errorText', () => {
  it('English keeps the sentence the server sent', () => {
    expect(errorText(new ApiError(409, 'Email already registered.'))).toBe('Email already registered.')
  })
  it('Arabic picks a sentence by status and never shows the English one', () => {
    const text = errorText(new ApiError(409, 'Email already registered.'), ar, 'ar')
    expect(text).toBe(ar.errors.status(409))
    expect(text).not.toMatch(/[A-Za-z]/)
  })
  it('every common status has an Arabic sentence without Latin letters', () => {
    for (const status of [0, 400, 401, 403, 404, 409, 422, 429, 500, 503, 418]) {
      expect(ar.errors.status(status)).not.toMatch(/[A-Za-z]/)
    }
  })
  it('something that is not an ApiError gets the generic sentence', () => {
    expect(errorText(new Error('x'), ar, 'ar')).toBe(ar.common.somethingWrong)
  })
})

describe('labels', () => {
  it('translates known units and aisles, passes unknown ones through', () => {
    expect(unitLabel('kg', ar)).toBe('كغ')
    expect(unitLabel('bunch', ar)).toBe('bunch')
    expect(categoryLabel('Dairy & eggs', ar)).toBe('الألبان والبيض')
    expect(categoryLabel('Produce', ar)).toBe('Produce')
  })
})

describe('builders in Arabic', () => {
  it('status pill', () => {
    const s = { status: 'overdue', days_until: -2 } as never
    expect(statusLabel(s, ar)).toBe('متأخر يومين')
  })
  it('confirmation and options', () => {
    expect(confirmation('snooze', 'Milk', ar)).toBe('تم إخفاء \u2068Milk\u2069 لمدة 7 أيام')
    const opts = feedbackOptions({ scope_type: 'user' } as never, [], ar)
    expect(opts.map((o) => o.action)).toEqual(['snooze', 'never'])
    expect(opts[0].title).toBe('ليس الآن')
  })
  it('printed list: Arabic aisle names, Arabic units, "other" still last', () => {
    const item = (id: number, name: string, category: string | null, unit: string) =>
      ({ id, list_id: 1, product_name: name, quantity: '2.000', unit, product_id: id, status: 'needed', category }) as never
    const groups = groupedLines(
      [item(1, 'Candles', null, 'piece'), item(2, 'Milk', 'Dairy & eggs', 'liter')],
      ar,
      'ar',
    )
    expect(groups.map((g) => g.category)).toEqual(['الألبان والبيض', 'أخرى'])
    expect(groups[0].lines[0].amount).toBe('2 لتر')
  })
  it('account messages', () => {
    expect(accountErrorMessage('change-password', new ApiError(403, 'x'), ar, 'ar')).toBe(ar.account.wrongCurrent)
  })
})
