/**
 * Helpers for the PRINTED shopping list, kept as plain functions so they can be
 * unit-tested without a browser (print.test.ts).
 *
 * What goes on paper: only what is still to buy, one line each, with the
 * quantity, in alphabetical order (easy to scan in a shop). Items already
 * marked purchased are left out: they are not needed at the market.
 */
import type { ShoppingListItem } from '../../api/types'
import { shownName } from '../products/names'
import { categoryLabel, unitLabel } from '../../i18n/errors'
import { intlLocale, type Locale } from '../../i18n/locale'
import { MESSAGES, type Messages } from '../../i18n/messages'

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

/** A block of the printed list: one aisle and the things to buy in it. */
export interface PrintGroup {
  category: string
  lines: PrintLine[]
}

/** Items with no category (free-text) go here, at the end of the list. */
export const OTHER_CATEGORY = 'Other'

/** A-Z in the language of the names being shown (Arabic names sort as Arabic). */
function byName(tag: string) {
  return (a: PrintLine, b: PrintLine): number =>
    a.name.localeCompare(b.name, tag, { sensitivity: 'base' })
}


/**
 * The printed list, grouped by aisle.
 *
 * WHY: in a shop you walk aisle by aisle. A list grouped by category means
 * one pass through the shop instead of zig-zagging. Categories are A to Z,
 * "Other" always last; items inside a category are A to Z. Only items still
 * needed are included.
 */
export function groupedLines(
  items: ShoppingListItem[],
  t: Messages = MESSAGES.en,
  locale: Locale = 'en',
): PrintGroup[] {
  const groups = new Map<string, PrintLine[]>()
  for (const item of items) {
    if (item.status !== 'needed') continue
    const key = item.category?.trim() || OTHER_CATEGORY
    const line: PrintLine = {
      id: item.id,
      name: shownName(item),
      amount: `${formatQuantity(item.quantity)} ${unitLabel(item.unit, t)}`,
    }
    groups.set(key, [...(groups.get(key) ?? []), line])
  }
  // The stored (English) key decides "Other goes last"; the SHOWN name (in the
  // person's language) decides the A-Z order, so Arabic aisles sort as Arabic.
  const tag = intlLocale(locale)
  return [...groups.entries()]
    .map(([key, lines]) => ({
      key,
      category: key === OTHER_CATEGORY ? t.categories.other : categoryLabel(key, t),
      lines: [...lines].sort(byName(tag)),
    }))
    .sort((a, b) => {
      if (a.key === OTHER_CATEGORY) return 1
      if (b.key === OTHER_CATEGORY) return -1
      return a.category.localeCompare(b.category, tag, { sensitivity: 'base' })
    })
    .map(({ category, lines }) => ({ category, lines }))
}

/** Number of lines across all groups. */
export function countLines(groups: PrintGroup[]): number {
  return groups.reduce((n, g) => n + g.lines.length, 0)
}

/**
 * The list as plain text for WhatsApp / Messages / notes.
 * Emoji-free and simple so it pastes well anywhere:
 *
 *   Weekly shop - Friday 13 November 2026
 *
 *   Dairy
 *   - Milk (2 liter)
 */
export function shareText(listName: string, dateText: string, groups: PrintGroup[]): string {
  const blocks = groups.map(
    (g) => `${g.category}\n` + g.lines.map((l) => `- ${l.name} (${l.amount})`).join('\n'),
  )
  return `${listName} - ${dateText}\n\n${blocks.join('\n\n')}`
}

/** The date at the top of the paper, for example "Friday 13 November 2026". */
export function printDate(d: Date, locale: Locale = 'en'): string {
  return d.toLocaleDateString(intlLocale(locale), {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })
}

/**
 * Share the list as text. On phones this opens the native share sheet
 * (WhatsApp, Messages...). Where that does not exist (most desktops) the text
 * is copied to the clipboard instead.
 * Returns what happened so the page can tell the person.
 */
export async function shareList(title: string, text: string): Promise<'shared' | 'copied' | 'failed'> {
  try {
    if (typeof navigator.share === 'function') {
      await navigator.share({ title, text })
      return 'shared'
    }
    await navigator.clipboard.writeText(text)
    return 'copied'
  } catch (e) {
    // Closing the share sheet throws AbortError: that is a choice, not a failure.
    if (e instanceof DOMException && e.name === 'AbortError') return 'shared'
    return 'failed'
  }
}
