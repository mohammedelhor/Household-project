/**
 * The shopping list as it appears ON PAPER. On screen it is hidden
 * (`hidden`); when the browser prints, it is the only thing shown
 * (`print:block`), because ListPage hides everything else with `print:hidden`.
 *
 * Plain black on white, large type, and an empty square before each item to
 * tick with a pen in the shop. A few blank lines at the end are for things
 * remembered on the way. Items are grouped by aisle so the shop is walked once.
 */
import { countLines, type PrintGroup } from '../features/lists/print'
import { useLocale } from '../i18n/LocaleProvider'

export default function PrintSheet({
  listName,
  dateText,
  groups,
}: {
  listName: string
  dateText: string
  groups: PrintGroup[]
}) {
  const { t } = useLocale()
  const total = countLines(groups)
  return (
    <section aria-hidden="true" className="hidden px-2 text-black print:block">
      <h1 className="text-2xl font-bold">{listName}</h1>
      <p className="mb-4 text-sm">
        {dateText} · {t.count.items(total)}
      </p>

      {groups.map((group) => (
        <div key={group.category} className="mb-3 break-inside-avoid">
          <h2 className="border-b-2 border-black pb-1 text-sm font-bold tracking-wide uppercase">
            {group.category}
          </h2>
          <ul>
            {group.lines.map((line) => (
              <li
                key={line.id}
                className="flex items-center gap-3 border-b border-gray-400 py-2.5 text-lg break-inside-avoid"
              >
                <span className="inline-block h-5 w-5 shrink-0 border-2 border-black" />
                <span className="flex-1 font-medium">{line.name}</span>
                <span>{line.amount}</span>
              </li>
            ))}
          </ul>
        </div>
      ))}

      <p className="mt-6 text-sm">{t.print.anythingElse}</p>
      {[0, 1, 2].map((i) => (
        <div key={i} className="h-9 border-b border-gray-400" />
      ))}

      <p className="mt-6 text-xs text-gray-600">{t.appName}</p>
    </section>
  )
}
