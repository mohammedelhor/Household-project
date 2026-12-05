/**
 * Add an item: SEARCH FIRST. The shared catalog must not fill with duplicates
 * ("milk" and "Milk "), because a duplicate splits one product's purchase
 * history in two and weakens its suggestions. So: look for the product, pick
 * it, and only offer "create new" when nothing matches.
 */
import { useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { UNITS, type Product } from '../api/types'
import { useAddItem } from '../features/lists/api'
import { useCreateProduct, useProductSearch } from '../features/products/api'
import { shownProductName } from '../features/products/names'
// categoryLabel/unitLabel: "Dairy & eggs" -> "الألبان والبيض", "kg" -> "كغ"
import { categoryLabel, errorText, unitLabel } from '../i18n/errors'
import { useLocale } from '../i18n/LocaleProvider'
import { useDebounce } from '../lib/useDebounce'

export default function AddItemPage() {
  const { t, locale } = useLocale()
  const listId = Number(useParams().listId)
  const navigate = useNavigate()
  // /lists/3/add?q=Milk opens with the search already filled in (used by
  // the "Add" button of a suggestion)
  const [searchParams] = useSearchParams()

  const [text, setText] = useState(searchParams.get('q') ?? '')
  const term = useDebounce(text, 300) // ask the server when the user pauses
  const search = useProductSearch(term)
  const createProduct = useCreateProduct()
  const addItem = useAddItem(listId)

  const [chosen, setChosen] = useState<Product | null>(null)
  const [quantity, setQuantity] = useState('1')
  const [unit, setUnit] = useState<string>('piece')
  const [error, setError] = useState<string | null>(null)

  function choose(product: Product) {
    setChosen(product)
    // start from the product's usual unit when it is one we accept
    if (product.default_unit && (UNITS as readonly string[]).includes(product.default_unit)) {
      setUnit(product.default_unit)
    }
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault()
    setError(null)
    if (chosen === null || addItem.isPending) return // Enter pressed twice must add once
    try {
      await addItem.mutateAsync({
        product_id: chosen.id,
        quantity: quantity.trim().replace(',', '.'), // "1,5" -> "1.5"
        unit,
      })
      navigate(`/lists/${listId}`, { replace: true })
    } catch (e) {
      setError(errorText(e, t, locale))
    }
  }

  async function onCreateNew() {
    setError(null)
    try {
      const product = await createProduct.mutateAsync({ name: text.trim() })
      choose(product)
    } catch (e) {
      setError(errorText(e, t, locale))
    }
  }

  const results = search.data ?? []
  const typed = text.trim().length > 0

  return (
    <main className="flex flex-col gap-4 px-5 pt-5">
      <header className="flex items-center gap-1">
        <Link to={`/lists/${listId}`} aria-label={t.common.close} className="flex h-11 w-11 items-center justify-center">
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
        </Link>
        <h1 className="text-xl font-bold tracking-tight">{t.add.title}</h1>
      </header>

      {/* ---- step 1: find the product ---- */}
      <div className="flex flex-col gap-1.5">
        <label htmlFor="q" className="text-sm font-medium">{t.add.question}</label>
        <input
          id="q"
          type="search"
          autoComplete="off"
          maxLength={100}
          value={text}
          onChange={(e) => {
            setText(e.target.value)
            setChosen(null) // typing again means "search again"
          }}
          className="h-13 rounded-2xl border-2 border-brand bg-card px-3.5 text-base"
        />
      </div>

      {chosen === null && typed && (
        <>
          {search.isFetching && <p role="status" className="text-sm text-muted">{t.add.searching}</p>}

          {results.length > 0 && (
            <ul className="rounded-2xl border border-line bg-card">
              {results.map((p) => (
                <li key={p.id} className="border-b border-line last:border-b-0">
                  <button
                    type="button"
                    onClick={() => choose(p)}
                    className="flex min-h-14 w-full items-center gap-3 px-4 py-2 text-start"
                  >
                    <span className="flex flex-1 flex-col">
                      <span className="text-base font-semibold">{shownProductName(p)}</span>
                      <span className="text-[13px] text-muted">
                        {[
                          p.category && categoryLabel(p.category, t),
                          p.default_unit && t.add.usuallyIn(unitLabel(p.default_unit, t)),
                        ]
                          .filter(Boolean)
                          .join(' · ') || t.add.noDetails}
                      </span>
                    </span>
                    <span className="text-sm font-semibold text-brand">{t.add.select}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}

          {search.isSuccess && results.length === 0 && (
            <p className="text-sm text-muted">{t.add.noMatch(term.trim())}</p>
          )}

          <div className="flex flex-col gap-1.5 rounded-2xl bg-brand-soft p-4">
            <span className="text-[15px] font-semibold text-brand-dark">{t.add.notWhatYouMeant}</span>
            <span className="text-[13px] leading-snug text-[#33453b]">
              {t.add.advice}
            </span>
            <button
              type="button"
              onClick={onCreateNew}
              disabled={createProduct.isPending || search.isFetching}
              className="mt-1 min-h-11 text-start text-[15px] font-semibold text-brand-dark disabled:opacity-60"
            >
              {createProduct.isPending ? t.common.creating : t.add.createNew(text.trim())}
            </button>
          </div>
        </>
      )}

      {/* ---- step 2: how much ---- */}
      {chosen !== null && (
        <form onSubmit={onSubmit} className="flex flex-col gap-4">
          <div className="rounded-2xl border border-line bg-card px-4 py-3">
            <span className="text-base font-semibold">{shownProductName(chosen)}</span>
          </div>

          <div className="flex gap-3">
            <div className="flex flex-1 flex-col gap-1.5">
              <label htmlFor="qty" className="text-[13px] text-muted">{t.add.amount}</label>
              {/* a number is typed left-to-right in every language */}
              <input
                id="qty"
                inputMode="decimal"
                dir="ltr"
                required
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                className="h-12 rounded-xl border border-field bg-card px-3.5 text-base"
              />
            </div>
            <div className="flex flex-1 flex-col gap-1.5">
              <label htmlFor="unit" className="text-[13px] text-muted">{t.add.unit}</label>
              <select
                id="unit"
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
                className="h-12 rounded-xl border border-field bg-card px-2.5 text-base"
              >
                {/* the VALUE sent to the server stays "kg"; only the shown word is translated */}
                {UNITS.map((u) => (
                  <option key={u} value={u}>{t.units.long[u] ?? u}</option>
                ))}
              </select>
            </div>
          </div>

          <button
            type="submit"
            disabled={addItem.isPending}
            className="h-13 rounded-2xl bg-brand text-base font-semibold text-white disabled:opacity-60"
          >
            {addItem.isPending ? t.add.adding : t.add.addToList}
          </button>
        </form>
      )}

      {error !== null && (
        <div role="alert" className="rounded-lg bg-danger-soft px-3 py-2.5 text-sm text-danger">
          {error}
        </div>
      )}
    </main>
  )
}