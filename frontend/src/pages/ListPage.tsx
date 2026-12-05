/** One shopping list: what to buy, what is bought, and a button to add. */
import { useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ApiError } from '../api/client'
import type { ShoppingListItem } from '../api/types'
import { withoutPending } from '../features/lists/pendingDelete'
import { shownName } from '../features/products/names'
import PrintSheet from '../components/PrintSheet'
import Toast from '../components/Toast'
import {
  useDeleteItem,
  useListItems,
  useLists,
  useSetItemStatus,
} from '../features/lists/api'
import { formatQuantity, groupedLines, printDate, shareList, shareText } from '../features/lists/print'
// errorText: a failure in the person's language; unitLabel: "kg" -> "كغ"
import { errorText, unitLabel } from '../i18n/errors'
import { useLocale } from '../i18n/LocaleProvider'

function ItemRow({
  item,
  onToggle,
  onDelete,
}: {
  item: ShoppingListItem
  onToggle: () => void
  onDelete: () => void
}) {
  // every text of the current language: t.list.remove(...), t.common.undo ...
  const { t } = useLocale()
  const bought = item.status === 'purchased'
  return (
    <div className="flex items-center gap-1 border-b border-line py-1.5 ps-2 pe-1 last:border-b-0">
      <button
        type="button"
        onClick={onToggle}
        aria-label={bought ? t.list.markNeeded(shownName(item)) : t.list.markBought(shownName(item))}
        className="flex h-11 w-11 items-center justify-center"
      >
        {bought ? (
          <span className="flex h-6 w-6 items-center justify-center rounded-full bg-brand text-white">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
          </span>
        ) : (
          <span className="block h-6 w-6 rounded-full border-2 border-[#8fa397]" />
        )}
      </button>
      <div className="flex flex-1 flex-col">
        <span className={`text-base font-medium ${bought ? 'text-muted line-through' : ''}`}>
          {shownName(item)}
        </span>
        <span className="text-[13px] text-muted">
          {formatQuantity(item.quantity)} {unitLabel(item.unit, t)}
        </span>
      </div>
      <button
        type="button"
        onClick={onDelete}
        aria-label={t.list.remove(shownName(item))}
        className="flex h-11 w-11 items-center justify-center text-muted"
      >
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
      </button>
    </div>
  )
}

export default function ListPage() {
  const { t, locale } = useLocale()
  const listId = Number(useParams().listId)
  const lists = useLists()
  const items = useListItems(listId)
  const setStatus = useSetItemStatus(listId)
  const remove = useDeleteItem(listId)
  // The day shown on the printed list (read once, so renders stay predictable).
  const [openedAt] = useState(() => new Date())
  // The item that just moved to Purchased, so the person can undo a mistaken tap.
  const [justBought, setJustBought] = useState<{ itemId: number; name: string } | null>(null)

  // ---- delete with Undo -------------------------------------------------
  // Tapping X does NOT delete at once: the item is hidden and a message offers
  // Undo. The real DELETE is sent when the message goes away (or when the
  // person leaves the screen / starts another action). Undo = nothing was sent.
  const [pendingDelete, setPendingDelete] = useState<{ itemId: number; name: string } | null>(null)
  // After the message goes away the item stays hidden until the server has
  // answered, so it does not flash back for a moment.
  const [committingId, setCommittingId] = useState<number | null>(null)
  const pendingRef = useRef(pendingDelete)
  useEffect(() => {
    pendingRef.current = pendingDelete
  })

  function commitDelete(itemId: number) {
    setCommittingId(itemId)
    remove.mutate(itemId, { onSettled: () => setCommittingId(null) })
  }
  /** Send the waiting delete now (used when something else is about to happen). */
  function flushPendingDelete() {
    if (pendingDelete) commitDelete(pendingDelete.itemId)
    setPendingDelete(null)
  }
  // Leaving the screen means "yes, delete it": do not lose it silently.
  useEffect(() => {
    return () => {
      if (pendingRef.current) remove.mutate(pendingRef.current.itemId)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only on unmount; the ref always holds the newest value
  }, [])

  const list = lists.data?.find((l) => l.id === listId)
  // the API returns items in no particular order: oldest first is stable
  const visible = withoutPending(items.data ?? [], pendingDelete?.itemId ?? committingId)
  const sorted = [...visible].sort((a, b) => a.id - b.id)
  const needed = sorted.filter((i) => i.status === 'needed')
  const bought = sorted.filter((i) => i.status === 'purchased')

  // The paper / shared list, grouped by aisle. `t` and `locale` make the aisle
  // names, units and A-Z order follow the person's language.
  const groups = groupedLines(sorted, t, locale)
  // Tells the person what Share did ("Copied" on desktop, where there is no share sheet).
  const [shareNote, setShareNote] = useState<string | null>(null)
  async function onShare() {
    const title = list?.name ?? t.list.shopping
    const result = await shareList(title, shareText(title, printDate(openedAt, locale), groups))
    setShareNote(result === 'copied' ? t.list.copied : result === 'failed' ? t.list.shareFailed : null)
  }

  function startDelete(item: ShoppingListItem) {
    flushPendingDelete() // a second delete sends the first one for real
    setJustBought(null) // one message at a time
    setPendingDelete({ itemId: item.id, name: shownName(item) })
  }

  const actionError = setStatus.error ?? remove.error

  return (
    <>
      <main className="relative flex flex-col gap-5 px-5 pt-5 print:hidden">
        <header className="flex items-center gap-1">
          {/* rtl:-scale-x-100 flips the arrow so "back" points the right way in Arabic */}
          <Link to="/lists" aria-label={t.list.back} className="flex h-11 w-11 items-center justify-center">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="rtl:-scale-x-100"><path d="M15 6l-6 6 6 6" /></svg>
          </Link>
          <div className="flex flex-col">
            <h1 className="text-xl font-bold tracking-tight">{list?.name ?? t.list.shopping}</h1>
            {list && (
              <span className="text-[13px] text-muted">
                {list.scope_type === 'household' ? t.list.household : t.list.personal}
              </span>
            )}
          </div>
          {needed.length > 0 && (
            <div className="ms-auto flex items-center">
              <button
                type="button"
                onClick={() => void onShare()}
                aria-label={t.list.shareAria}
                className="flex min-h-11 items-center gap-1.5 rounded-xl px-3 text-sm font-semibold text-brand"
              >
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 12v7a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-7M16 6l-4-4-4 4M12 2v14" /></svg>
                {t.list.share}
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                aria-label={t.list.printAria}
                className="flex min-h-11 items-center gap-1.5 rounded-xl px-3 text-sm font-semibold text-brand"
              >
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M7 9V4h10v5M7 17H5a1 1 0 0 1-1-1v-5a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v5a1 1 0 0 1-1 1h-2M7 14h10v6H7z" /></svg>
                {t.list.print}
              </button>
            </div>
          )}
        </header>

        {shareNote && <p role="status" className="rounded-lg bg-brand-soft px-3 py-2.5 text-sm text-brand-dark">{shareNote}</p>}
        {items.isPending && <p role="status" className="text-muted">{t.common.loading}</p>}
        {items.isError && (
          <div role="alert" className="flex flex-col items-start gap-2.5 rounded-lg bg-danger-soft px-3 py-2.5 text-sm text-danger">
            <span>
              {items.error instanceof ApiError && items.error.status === 404
                ? t.list.notFound
                : t.list.loadFailed}
            </span>
            {/* "Not found" will not change by asking again: only offer retry otherwise */}
            {!(items.error instanceof ApiError && items.error.status === 404) && (
              <button
                type="button"
                onClick={() => void items.refetch()}
                disabled={items.isFetching}
                className="min-h-11 rounded-lg bg-brand px-4 text-sm font-semibold text-white disabled:opacity-60"
              >
                {items.isFetching ? t.common.trying : t.common.tryAgain}
              </button>
            )}
          </div>
        )}
        {actionError && (
          <p role="alert" className="rounded-lg bg-danger-soft px-3 py-2.5 text-sm text-danger">
            {errorText(actionError, t, locale)}
          </p>
        )}

        {items.isSuccess && sorted.length === 0 && (
          <p className="text-muted">{t.list.empty}</p>
        )}

        {needed.length > 0 && (
          <section aria-label={t.list.toBuy} className="flex flex-col gap-2">
            <h2 className="text-[13px] font-semibold uppercase tracking-wider text-muted">
              {t.list.withCount(t.list.toBuy, needed.length)}
            </h2>
            <div className="rounded-2xl border border-line bg-card">
              {needed.map((item) => (
                <ItemRow
                  key={item.id}
                  item={item}
                  onToggle={() => {
                    flushPendingDelete()
                    // The list already moved (optimistic), so offer Undo at once;
                    // if the server refuses, the list is restored and the message goes.
                    setJustBought({ itemId: item.id, name: shownName(item) })
                    setStatus.mutate(
                      { itemId: item.id, status: 'purchased' },
                      { onError: () => setJustBought(null) },
                    )
                  }}
                  onDelete={() => startDelete(item)}
                />
              ))}
            </div>
          </section>
        )}

        {bought.length > 0 && (
          <section aria-label={t.list.purchased} className="flex flex-col gap-2">
            <h2 className="text-[13px] font-semibold uppercase tracking-wider text-muted">
              {t.list.withCount(t.list.purchased, bought.length)}
            </h2>
            <div className="rounded-2xl border border-line bg-card">
              {bought.map((item) => (
                <ItemRow
                  key={item.id}
                  item={item}
                  onToggle={() => setStatus.mutate({ itemId: item.id, status: 'needed' })}
                  onDelete={() => startDelete(item)}
                />
              ))}
            </div>
            <p className="text-xs leading-snug text-muted">
              {t.list.historyNote}
            </p>
          </section>
        )}

        {/* `end-5` = the side where text ENDS: right in English, left in Arabic */}
        {!items.isError && (
        <Link
          to={`/lists/${listId}/add`}
          className="fixed bottom-24 end-5 md:bottom-8 flex h-14 items-center gap-2 rounded-full bg-brand px-5 text-base font-semibold text-white shadow-lg"
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
          {t.list.addItem}
        </Link>
        )}

        {pendingDelete !== null && (
          <Toast
            raised
            message={t.list.removed(pendingDelete.name)}
            actionLabel={t.common.undo}
            onAction={() => setPendingDelete(null)}
            onClose={flushPendingDelete}
          />
        )}

        {/* The item did not vanish: it moved to Purchased. One tap brings it back. */}
        {justBought !== null && (
          <Toast
            raised
            message={t.list.moved(justBought.name)}
            actionLabel={t.common.undo}
            onAction={() => {
              setStatus.mutate({ itemId: justBought.itemId, status: 'needed' })
              setJustBought(null)
            }}
            onClose={() => setJustBought(null)}
          />
        )}
      </main>

      {/* What the printer sees: only this (the page above is print:hidden). */}
      <PrintSheet
        listName={list?.name ?? t.list.shopping}
        dateText={printDate(openedAt, locale)}
        groups={groups}
      />
    </>
  )
}