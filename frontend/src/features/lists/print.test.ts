import { describe, expect, it } from 'vitest'
import type { ShoppingListItem } from '../../api/types'
import { formatQuantity, printableLines, printDate } from './print'

function item(id: number, name: string, status: 'needed' | 'purchased', quantity = '1.000', unit = 'kg'): ShoppingListItem {
  return { id, list_id: 1, product_name: name, quantity, unit, product_id: id, status }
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

describe('printableLines', () => {
  it('keeps only what is still needed', () => {
    const got = printableLines([item(1, 'Milk', 'needed'), item(2, 'Rice', 'purchased')])
    expect(got.map((l) => l.name)).toEqual(['Milk'])
  })

  it('sorts A to Z ignoring upper/lower case', () => {
    const got = printableLines([
      item(1, 'rice', 'needed'),
      item(2, 'Apples', 'needed'),
      item(3, 'bread', 'needed'),
    ])
    expect(got.map((l) => l.name)).toEqual(['Apples', 'bread', 'rice'])
  })

  it('shows quantity and unit together', () => {
    const [line] = printableLines([item(1, 'Milk', 'needed', '2.000', 'liter')])
    expect(line.amount).toBe('2 liter')
  })

  it('returns nothing for an empty list (so the Print button can stay off)', () => {
    expect(printableLines([])).toEqual([])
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