/**
 * الاقتراحات: ما سيحتاجه البيت/أنت على الأرجح قريباً.
 * قواعد الصياغة من docs/UI_CONTRACT.md:
 *  - تقديرات ("likely needed around ...") لا "سينفد"؛
 *  - history_strength تلميح هادئ عن كمية التاريخ، لا نسبة ولا درجة ولا "ثقة"؛
 *  - الاقتراح بلا تاريخ كافٍ لا يُظهر موعداً ولا لون استعجال.
 */
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ApiError } from '../api/client'
import type { ShoppingListSummary, Suggestion } from '../api/types'
import { useLists } from '../features/lists/api'
import { useSuggestions } from '../features/suggestions/api'
import { historyHint, statusClasses, statusLabel } from '../features/suggestions/format'

/** "2026-11-12" -> "12 Nov". نقرأه كتاريخ محلي عمداً: new Date("2026-11-12")
 *  يُقرأ منتصف ليل UTC وقد يظهر اليوم السابق في بعض المناطق الزمنية. */
function formatDay(isoDate: string): string {
  const [y, m, d] = isoDate.split('-').map(Number)
  return new Date(y, m - 1, d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
}

/** القائمة التي يُضاف إليها الاقتراح: قائمة الأسرة لإيقاع الأسرة، وقائمتك لإيقاعك. */
function targetList(s: Suggestion, lists: ShoppingListSummary[]): ShoppingListSummary | undefined {
  return lists.find((l) => l.scope_type === s.scope_type)
}

function SuggestionCard({ s, lists }: { s: Suggestion; lists: ShoppingListSummary[] }) {
  const target = targetList(s, lists)
  const hasDate = s.status !== 'unknown' && s.expected_date !== null

  return (
    <div className="flex items-center gap-3 border-b border-line px-4 py-3.5 last:border-b-0">
      <div className="flex flex-1 flex-col gap-1">
        <span className="text-base font-semibold">{s.product_name}</span>
        {hasDate && (
          <span className="text-[13px] text-muted">
            Likely needed around {formatDay(s.expected_date!)}
            {s.typical_gap_days !== null && ` · usually every ~${s.typical_gap_days} days`}
          </span>
        )}
        <span className="text-xs text-muted">
          {historyHint(s.history_strength)} · {s.scope_type === 'household' ? 'household' : 'you'}
        </span>
      </div>

      <div className="flex flex-col items-end gap-2">
        {hasDate && (
          <span className={`whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ${statusClasses(s.status)}`}>
            {statusLabel(s)}
          </span>
        )}
        {s.already_on_list && s.on_list_id !== null ? (
          <Link to={`/lists/${s.on_list_id}`} className="flex min-h-11 items-center text-sm font-semibold text-brand">
            On your list
          </Link>
        ) : target ? (
          <Link
            to={`/lists/${target.id}/add?q=${encodeURIComponent(s.product_name)}`}
            className="flex min-h-11 min-w-16 items-center justify-center rounded-xl bg-brand px-4 text-sm font-semibold text-white"
          >
            Add
          </Link>
        ) : null}
      </div>
    </div>
  )
}

function Group({
  title,
  titleClass,
  items,
  lists,
}: {
  title: string
  titleClass: string
  items: Suggestion[]
  lists: ShoppingListSummary[]
}) {
  if (items.length === 0) return null
  return (
    <section aria-label={title} className="flex flex-col gap-2">
      <h2 className={`text-[13px] font-semibold uppercase tracking-wider ${titleClass}`}>{title}</h2>
      <div className="rounded-2xl border border-line bg-card">
        {items.map((s) => (
          <SuggestionCard key={`${s.scope_type}-${s.scope_id}-${s.product_id}`} s={s} lists={lists} />
        ))}
      </div>
    </section>
  )
}

export default function SuggestionsPage() {
  const suggestions = useSuggestions()
  const lists = useLists()

  // لحظة فتح الشاشة (تُقرأ مرة واحدة حتى تبقى إعادة الرسم متوقعة)
  const [openedAt] = useState(() => Date.now())

  const all = suggestions.data?.suggestions ?? []
  const myLists = lists.data ?? []

  // "stale": ملف الاقتراحات أقدم من الحد الذي يضعه الخادم
  const staleDays = suggestions.data
    ? Math.floor((openedAt - new Date(suggestions.data.generated_at).getTime()) / 86_400_000)
    : 0

  return (
    <main className="flex flex-col gap-5 px-5 pt-7">
      <header className="flex flex-col gap-1">
        <h1 className="text-2xl font-bold tracking-tight">Suggestions</h1>
        <p className="text-sm leading-snug text-muted">
          Estimates from what you bought before. They are guesses, not promises.
        </p>
      </header>

      {suggestions.isPending && <p role="status" className="text-muted">Loading…</p>}

      {suggestions.isError && (
        <p className="rounded-xl bg-card px-4 py-3 text-sm text-muted">
          {suggestions.error instanceof ApiError && suggestions.error.status === 503
            ? 'Suggestions are not available yet.'
            : 'Could not load suggestions.'}
        </p>
      )}

      {suggestions.data?.stale && (
        <div role="status" className="rounded-xl bg-[#fbefd5] px-3.5 py-2.5 text-[13px] leading-snug text-[#5c3b00]">
          Suggestions were last updated {staleDays} {staleDays === 1 ? 'day' : 'days'} ago and may be out of date.
        </div>
      )}

      {suggestions.isSuccess && all.length === 0 && (
        <p className="text-muted">
          Nothing to suggest yet. Mark items as purchased and suggestions will appear.
        </p>
      )}

      <Group title="Overdue" titleClass="text-danger" lists={myLists}
        items={all.filter((s) => s.status === 'overdue')} />
      <Group title="Due soon" titleClass="text-[#7a4e00]" lists={myLists}
        items={all.filter((s) => s.status === 'due_soon')} />
      <Group title="Later" titleClass="text-muted" lists={myLists}
        items={all.filter((s) => s.status === 'not_yet')} />
      <Group title="Not enough history yet" titleClass="text-muted" lists={myLists}
        items={all.filter((s) => s.status === 'unknown')} />
    </main>
  )
}