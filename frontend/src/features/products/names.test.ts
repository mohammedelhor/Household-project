import { describe, expect, it } from 'vitest'
import { shownName, shownProductName } from './names'

describe('shownName', () => {
  it('prefers the display name', () => {
    expect(shownName({ display_name: 'حليب', product_name: 'Milk' })).toBe('حليب')
  })

  it('falls back to the stored name when there is none', () => {
    expect(shownName({ product_name: 'Milk' })).toBe('Milk')
    expect(shownName({ display_name: null, product_name: 'Milk' })).toBe('Milk')
    expect(shownName({ display_name: '  ', product_name: 'Milk' })).toBe('Milk')
  })
})

describe('shownProductName', () => {
  it('prefers the display name, else the stored name', () => {
    expect(shownProductName({ display_name: 'لبن', name: 'Laban' })).toBe('لبن')
    expect(shownProductName({ name: 'Laban' })).toBe('Laban')
  })
})
