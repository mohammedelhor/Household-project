import { describe, expect, it } from 'vitest'
import { nextFocusIndex } from './focusTrap'

describe('nextFocusIndex', () => {
  it('moves forward one step', () => expect(nextFocusIndex(0, 4, false)).toBe(1))
  it('wraps from the last element to the first', () => expect(nextFocusIndex(3, 4, false)).toBe(0))
  it('moves backward one step', () => expect(nextFocusIndex(2, 4, true)).toBe(1))
  it('wraps from the first element to the last when going backwards', () => expect(nextFocusIndex(0, 4, true)).toBe(3))
  it('pulls focus in when it is outside (first on Tab, last on Shift+Tab)', () => {
    expect(nextFocusIndex(-1, 4, false)).toBe(0)
    expect(nextFocusIndex(-1, 4, true)).toBe(3)
  })
  it('does nothing when there is nothing to focus', () => expect(nextFocusIndex(-1, 0, false)).toBe(-1))
})