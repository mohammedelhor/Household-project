import { describe, expect, it, vi } from 'vitest'
import type { ShoppingListItem } from '../../api/types'
import { countLines, formatQuantity, groupedLines, printDate, shareList, shareText } from './print'

function item(id: number, name: string, status: 'needed' | 'purchased', quantity = '1.000', unit = 'kg', category: string | null = null): ShoppingListItem {
  return { id, list_id: 1, product_name: name, quantity, unit, product_id: id, status, category }
}

describe('formatQuantity', () => {
  it('writes quantities the way people do', () => {
    expect(formatQuantity('2.000')).toBe('2')
    expect(formatQuantity('1.500')).toBe('1.5')
    expect(formatQuantity('0.250')).toBe('0.25')
  })

  it('leaves something that is not a number untouched', () => {
    expect(formatQuantity('abc')).toBe('abc')
  })
})

describe('groupedLines', () => {
  const names = (g: ReturnType<typeof groupedLines>) => g.map((x) => [x.category, x.lines.map((l) => l.name)])

  it('prints the display name and sorts Arabic names as Arabic', () => {
    const arabic = (id: number, product: string, shown: string): ShoppingListItem => ({
      ...item(id, product, 'needed', '1', 'kg', 'Dairy'),
      display_name: shown,
    })
    const got = groupedLines(
      [arabic(1, 'Rice', 'رز'), arabic(2, 'Milk', 'حليب'), arabic(3, 'Eggs', 'بيض')],
      undefined,
      'ar',
    )
    // English order would be Eggs, Milk, Rice; the shown (Arabic) order is بيض, حليب, رز
    expect(got[0].lines.map((l) => l.name)).toEqual(['بيض', 'حليب', 'رز'])
  })

  it('falls back to the stored name when there is no display name', () => {
    const got = groupedLines([item(1, 'Milk', 'needed', '1', 'l', 'Dairy')], undefined, 'ar')
    expect(got[0].lines[0].name).toBe('Milk')
  })

  it('keeps only what is still needed', () => {
    const got = groupedLines([item(1, 'Milk', 'needed', '1', 'l', 'Dairy'), item(2, 'Rice', 'purchased', '1', 'kg', 'Pantry')])
    expect(names(got)).toEqual([['Dairy', ['Milk']]])
  })

  it('groups by category A to Z, items A to Z, ignoring case', () => {
    const got = groupedLines([
      item(1, 'rice', 'needed', '1', 'kg', 'Pantry'),
      item(2, 'Yogurt', 'needed', '1', 'kg', 'Dairy'),
      item(3, 'butter', 'needed', '1', 'kg', 'Dairy'),
      item(4, 'Apples', 'needed', '1', 'kg', 'Produce'),
    ])
    expect(names(got)).toEqual([
      ['Dairy', ['butter', 'Yogurt']],
      ['Pantry', ['rice']],
      ['Produce', ['Apples']],
    ])
  })

  it('puts items without a category under Other, always last', () => {
    const got = groupedLines([
      item(1, 'Candles', 'needed', '1', 'piece', null),
      item(2, 'Zucchini', 'needed', '1', 'kg', 'Produce'),
    ])
    expect(names(got)).toEqual([['Produce', ['Zucchini']], ['Other', ['Candles']]])
  })

  it('shows quantity and unit together', () => {
    const [group] = groupedLines([item(1, 'Milk', 'needed', '2.000', 'liter', 'Dairy')])
    expect(group.lines[0].amount).toBe('2 liter')
  })

  it('returns nothing for an empty list (so the buttons can stay off)', () => {
    expect(groupedLines([])).toEqual([])
  })

  it('counts lines across groups', () => {
    const got = groupedLines([item(1, 'a', 'needed', '1', 'kg', 'X'), item(2, 'b', 'needed', '1', 'kg', 'Y')])
    expect(countLines(got)).toBe(2)
  })
})

describe('shareText', () => {
  it('writes a readable, emoji-free message grouped by aisle', () => {
    const groups = groupedLines([
      item(1, 'Milk', 'needed', '2.000', 'liter', 'Dairy'),
      item(2, 'Candles', 'needed', '1.000', 'piece', null),
    ])
    expect(shareText('Weekly shop', 'Friday 13 November 2026', groups)).toBe(
      'Weekly shop - Friday 13 November 2026\n\nDairy\n- Milk (2 liter)\n\nOther\n- Candles (1 piece)',
    )
  })
})

describe('shareList', () => {
  it('copies to the clipboard where there is no share sheet', async () => {
    let copied = ''
    vi.stubGlobal('navigator', { clipboard: { writeText: async (t: string) => { copied = t } } })
    expect(await shareList('t', 'hello')).toBe('copied')
    expect(copied).toBe('hello')
    vi.unstubAllGlobals()
  })

  it('uses the share sheet when the device has one', async () => {
    const share = vi.fn(async () => {})
    vi.stubGlobal('navigator', { share })
    expect(await shareList('t', 'hello')).toBe('shared')
    expect(share).toHaveBeenCalledWith({ title: 't', text: 'hello' })
    vi.unstubAllGlobals()
  })

  it('does not call it a failure when the person closes the share sheet', async () => {
    vi.stubGlobal('navigator', { share: async () => { throw new DOMException('closed', 'AbortError') } })
    expect(await shareList('t', 'x')).toBe('shared')
    vi.unstubAllGlobals()
  })

  it('reports a real failure', async () => {
    vi.stubGlobal('navigator', { clipboard: { writeText: async () => { throw new Error('denied') } } })
    expect(await shareList('t', 'x')).toBe('failed')
    vi.unstubAllGlobals()
  })
})

describe('printDate', () => {
  it('names the weekday, day, month and year', () => {
    const text = printDate(new Date(2026, 10, 13)) // 13 November 2026, local time
    expect(text).toContain('Friday')
    expect(text).toContain('13')
    expect(text).toContain('November')
    expect(text).toContain('2026')
  })
})