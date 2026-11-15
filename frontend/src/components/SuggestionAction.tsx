/**
 * The action of a suggestion card: add it to the right list, or say it is
 * already there. ONE component for Home and for the Suggestions tab, so the
 * two screens can never disagree about what the button does.
 */
import { Link } from 'react-router-dom'
import type { ShoppingListSummary, Suggestion } from '../api/types'
import { targetList } from '../features/suggestions/home'

export default function SuggestionAction({ s, lists }: { s: Suggestion; lists: ShoppingListSummary[] }) {
  if (s.already_on_list && s.on_list_id !== null) {
    return (
      <Link to={`/lists/${s.on_list_id}`} className="flex min-h-11 items-center text-sm font-semibold text-brand">
        On your list
      </Link>
    )
  }
  const target = targetList(s, lists)
  // No list of that kind yet (for example a personal rhythm but no personal
  // list): send the person to the Lists tab, where they can create one.
  // Showing nothing here (as the Suggestions tab used to) leaves them stuck.
  const to = target ? `/lists/${target.id}/add?q=${encodeURIComponent(s.product_name)}` : '/lists'
  return (
    <Link
      to={to}
      className="flex min-h-11 min-w-16 items-center justify-center rounded-xl bg-brand px-4 text-sm font-semibold text-white"
    >
      {target ? 'Add' : 'Open lists'}
    </Link>
  )
}