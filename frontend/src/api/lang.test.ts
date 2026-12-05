import { describe, expect, it } from 'vitest'
import { withLang } from './lang'

describe('withLang', () => {
  it('starts the query string when there is none', () => {
    expect(withLang('/api/v1/suggestions', 'ar')).toBe('/api/v1/suggestions?lang=ar')
  })

  it('adds to an existing query string', () => {
    expect(withLang('/api/v1/products?search=milk&limit=10', 'en')).toBe(
      '/api/v1/products?search=milk&limit=10&lang=en',
    )
  })
})
