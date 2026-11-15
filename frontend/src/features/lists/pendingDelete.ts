/**
 * "Delete with Undo": the item is hidden at once, and only REALLY deleted
 * when the Undo message goes away. Tapping Undo cancels it, nothing was sent.
 *
 * WHY here and not on the server: the delete button sits right next to the
 * "purchased" circle, so a wrong tap is easy. Undo is the cure, and doing it
 * on the screen needs no new API.
 */
import type { ShoppingListItem } from '../../api/types'

/** The list without the item that is waiting to be deleted (the others untouched). */
export function withoutPending(items: ShoppingListItem[], pendingId: number | null): ShoppingListItem[] {
  return pendingId === null ? items : items.filter((i) => i.id !== pendingId)
}