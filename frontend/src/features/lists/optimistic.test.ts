import { describe, expect, it } from 'vitest'
import type { ShoppingListItem } from '../../api/types'
import { appendItem, withStatus } from './optimistic'

const item = (id: number, status: ShoppingListItem['status'] = 'needed'): ShoppingListItem => ({
  id, list_id: 1, product_name: `p${id}`, quantity: '1', unit: 'kg', product_id: id, status, category: null,
})

describe('withStatus', () => {
  it('changes only the chosen item', () => {
    const out = withStatus([item(1), item(2)], 2, 'purchased')
    expect(out.map((i) => i.status)).toEqual(['needed', 'purchased'])
  })
  it('does not modify the original list (React Query needs a new one)', () => {
    const original = [item(1)]
    withStatus(original, 1, 'purchased')
    expect(original[0].status).toBe('needed')
  })
  it('leaves untouched items as the very same objects', () => {
    const a = item(1)
    expect(withStatus([a, item(2)], 2, 'purchased')[0]).toBe(a)
  })
})

describe('appendItem', () => {
  it('adds a new item at the end', () => {
    expect(appendItem([item(1)], item(2)).map((i) => i.id)).toEqual([1, 2])
  })
  it('adds the same item only once', () => {
    const list = [item(1)]
    expect(appendItem(list, item(1))).toBe(list)
  })
})