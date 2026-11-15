import { describe, expect, it } from 'vitest'
import type { ShoppingListItem } from '../../api/types'
import { withoutPending } from './pendingDelete'

const item = (id: number): ShoppingListItem => ({
  id, list_id: 1, product_name: `p${id}`, quantity: '1', unit: 'kg', product_id: id, status: 'needed', category: null,
})

describe('withoutPending', () => {
  it('hides only the item waiting to be deleted', () => {
    expect(withoutPending([item(1), item(2), item(3)], 2).map((i) => i.id)).toEqual([1, 3])
  })
  it('changes nothing when nothing is pending', () => {
    const all = [item(1), item(2)]
    expect(withoutPending(all, null)).toBe(all)
  })
})