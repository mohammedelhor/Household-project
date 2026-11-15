/**
 * Pure helpers for "optimistic" list updates.
 *
 * WHY: every server call costs several database round trips, so waiting for it
 * makes a tap feel slow. Instead the screen changes AT ONCE with what we expect
 * the server to answer, and is put back if the server says no. These helpers
 * compute the expected list; they are plain functions so they are tested
 * without a browser.
 */
import type { ShoppingListItem } from '../../api/types'

/** The same list with one item's status changed (other items are the same objects). */
export function withStatus(
  items: ShoppingListItem[],
  itemId: number,
  status: ShoppingListItem['status'],
): ShoppingListItem[] {
  return items.map((i) => (i.id === itemId ? { ...i, status } : i))
}

/** The list with a new item added, once (adding the same id twice changes nothing). */
export function appendItem(items: ShoppingListItem[], item: ShoppingListItem): ShoppingListItem[] {
  return items.some((i) => i.id === item.id) ? items : [...items, item]
}