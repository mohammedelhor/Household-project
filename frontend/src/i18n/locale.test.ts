import { describe, expect, it } from 'vitest'
import { detectLocale, dirOf, intlLocale, isLocale } from './locale'
import { formatDay } from '../features/suggestions/home'
import { printDate } from '../features/lists/print'
import { MESSAGES } from './messages'

describe('direction', () => {
  it('Arabic is right-to-left, English left-to-right', () => {
    expect(dirOf('ar')).toBe('rtl')
    expect(dirOf('en')).toBe('ltr')
  })
})

describe('detectLocale', () => {
  it('a saved choice always wins', () => {
    expect(detectLocale('ar', ['en-US'], false)).toBe('ar')
    expect(detectLocale('en', ['ar-EG'], true)).toBe('en')
  })
  it('ignores a saved value that is not a language we have', () => {
    expect(detectLocale('fr', ['en-US'], false)).toBe('en')
    expect(isLocale('fr')).toBe(false)
  })
  it('uses the browser preference only when auto-detect is on', () => {
    expect(detectLocale(null, ['ar-EG', 'en'], false)).toBe('en')
    expect(detectLocale(null, ['ar-EG', 'en'], true)).toBe('ar')
  })
  it('takes the first SUPPORTED preference, matching "ar-SA" to "ar"', () => {
    expect(detectLocale(null, ['fr-FR', 'ar-SA'], true)).toBe('ar')
    expect(detectLocale(null, ['fr-FR', 'de'], true)).toBe('en')
  })
})

describe('dates and digits', () => {
  const day = new Date(2026, 10, 13) // 13 Nov 2026 (months count from 0)
  const options = { day: 'numeric', month: 'long', year: 'numeric' } as const

  it('Arabic uses Arabic month names but Western digits (the Gulf decision)', () => {
    const text = day.toLocaleDateString(intlLocale('ar'), options)
    expect(text).toMatch(/[\u0600-\u06FF]/) // Arabic letters (the month)
    expect(text).not.toMatch(/[\u0660-\u0669\u06F0-\u06F9]/) // no Arabic-Indic digits
    expect(text).toContain('2026')
    expect(text).toContain('13')
  })
  it('English keeps the British style the app already used', () => {
    expect(day.toLocaleDateString(intlLocale('en'), options)).toBe('13 November 2026')
  })
  it('Arabic dates are Gregorian, not Islamic (a 2026 date must say 2026)', () => {
    expect(day.toLocaleDateString(intlLocale('ar'), { year: 'numeric' })).toContain('2026')
  })
})

describe('messages', () => {
  /** every path of an object as "a.b.c" (functions count as leaves) */
  function paths(value: unknown, prefix = ''): string[] {
    if (typeof value !== 'object' || value === null) return [prefix]
    return Object.entries(value).flatMap(([k, v]) => paths(v, prefix ? `${prefix}.${k}` : k))
  }
  it('Arabic has exactly the same texts as English (nothing missing, nothing extra)', () => {
    expect(paths(MESSAGES.ar).sort()).toEqual(paths(MESSAGES.en).sort())
  })
  it('no text is empty', () => {
    for (const locale of ['en', 'ar'] as const) {
      const flat = JSON.stringify(MESSAGES[locale])
      expect(flat).not.toContain('""')
    }
  })
})

describe('Arabic wording', () => {
  const ar = MESSAGES.ar
  it('counts days with the Arabic number rules (1, 2, 3-10, 11+)', () => {
    expect([1, 2, 3, 10, 11, 25].map(ar.count.days)).toEqual([
      'يوم واحد', 'يومين', '3 أيام', '10 أيام', '11 يومًا', '25 يومًا',
    ])
  })
  it('counts items with the Arabic number rules', () => {
    expect([1, 2, 5, 12].map(ar.count.items)).toEqual(['عنصر واحد', 'عنصران', '5 عناصر', '12 عنصرًا'])
  })
  it('says today / yesterday / N days ago', () => {
    expect([0, 1, 4].map(ar.count.ago)).toEqual(['اليوم', 'أمس', 'منذ 4 أيام'])
  })
  it('has an Arabic name for every aisle of the catalog and every unit', () => {
    expect(Object.keys(ar.categories.names).sort()).toEqual(Object.keys(MESSAGES.en.categories.names).sort())
    expect(Object.keys(ar.units.long).sort()).toEqual(['g', 'kg', 'liter', 'ml', 'piece'])
    expect(Object.keys(ar.units.short).sort()).toEqual(['g', 'kg', 'liter', 'ml', 'piece'])
  })
  it('keeps English texts byte-identical to before for the strings tests rely on', () => {
    expect(MESSAGES.en.suggestion.late(2)).toBe('2 days late')
    expect(MESSAGES.en.suggestion.inDays(1)).toBe('In 1 day')
  })
})

describe('the date helpers follow the language', () => {
  const noon = new Date(2026, 10, 13, 12) // Friday 13 Nov 2026
  it('default is English, exactly as before', () => {
    expect(formatDay('2026-11-13')).toBe('13 Nov')
    expect(printDate(noon)).toMatch(/^Friday,? 13 November 2026$/) // newer ICU adds a comma
  })
  it('Arabic gives Arabic words with Western digits', () => {
    for (const text of [formatDay('2026-11-13', 'ar'), printDate(noon, 'ar')]) {
      expect(text).toMatch(/[\u0600-\u06FF]/)
      expect(text).not.toMatch(/[\u0660-\u0669\u06F0-\u06F9]/)
      expect(text).toContain('13')
    }
  })
})
