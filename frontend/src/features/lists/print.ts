/**
 * Helpers for the PRINTED shopping list, kept as plain functions so they can be
 * unit-tested without a browser (print.test.ts).
 *
 * What goes on paper: only what is still to buy, one line each, with the
 * quantity, in alphabetical order (easy to scan in a shop). Items already
 * marked purchased are left out: they are not needed at the market.
 */
import type { ShoppingListItem } from '../../api/types'

/** "2.000" -> "2", "1.500" -> "1.5": show quantities the way people write them. */
export function formatQuantity(q: string): string {
  const n = Number(q)
  return Number.isFinite(n) ? String(n) : q
}

export interface PrintLine {
  id: number
  name: string
  /** for example "2 liter" */
  amount: string
}

/** The lines of the printed list: items still needed, A to Z (ignoring case). */
export function printableLines(items: ShoppingListItem[]): PrintLine[] {
  return items
    .filter((item) => item.status === 'needed')
    .map((item) => ({
      id: item.id,
      name: item.product_name,
      amount: `${formatQuantity(item.quantity)} ${item.unit}`,
    }))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }))
}

/** The date at the top of the paper, for example "Friday 13 November 2026". */
export function printDate(d: Date): string {
  return d.toLocaleDateString('en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })
}