/**
 * إضافة عنصر: البحث أولاً. الكتالوج المشترك يجب ألا يمتلئ بالمكرر
 * ("milk" و "Milk ")، لأن المكرر يشطر تاريخ مشتريات منتج واحد إلى نصفين
 * ويُضعف اقتراحاته. فنبحث، نختار، ولا نعرض "إنشاء جديد" إلا إن لم يوجد تطابق.
 */
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useState, type FormEvent } from 'react'
import { ApiError } from '../api/client'
import { UNITS, type Product } from '../api/types'
import { useAddItem } from '../features/lists/api'
import { useCreateProduct, useProductSearch } from '../features/products/api'
import { useDebounce } from '../lib/useDebounce'

export default function AddItemPage() {
  const listId = Number(useParams().listId)
  const navigate = useNavigate()

  // /lists/3/add?q=Milk يفتح والبحث مكتوب فيه مسبقاً (لزر Add في الاقتراحات)
  const [searchParams] = useSearchParams()
  const [text, setText] = useState(searchParams.get('q') ?? '')
  const term = useDebounce(text, 300) // نسأل الخادم عندما يتوقف المستخدم
  const search = useProductSearch(term)
  const createProduct = useCreateProduct()
  const addItem = useAddItem(listId)

  const [chosen, setChosen] = useState<Product | null>(null)
  const [quantity, setQuantity] = useState('1')
  const [unit, setUnit] = useState<string>('piece')
  const [error, setError] = useState<string | null>(null)

  function choose(product: Product) {
    setChosen(product)
    // ابدأ بوحدة المنتج المعتادة إن كانت مما نقبله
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
      setError(e instanceof ApiError ? e.message : 'Something went wrong.')
    }
  }

  async function onCreateNew() {
    setError(null)
    try {
      const product = await createProduct.mutateAsync({ name: text.trim() })
      choose(product)
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Something went wrong.')
    }
  }

  const results = search.data ?? []
  const typed = text.trim().length > 0

  return (
    <main className="flex flex-col gap-4 px-5 pt-5">
      <header className="flex items-center gap-1">
        <Link to={`/lists/${listId}`} aria-label="Close" className="flex h-11 w-11 items-center justify-center">
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
        </Link>
        <h1 className="text-xl font-bold tracking-tight">Add item</h1>
      </header>

      {/* ---- الخطوة 1: ابحث عن المنتج ---- */}
      <div className="flex flex-col gap-1.5">
        <label htmlFor="q" className="text-sm font-medium">What do you need?</label>
        <input
          id="q"
          type="search"
          autoComplete="off"
          maxLength={100}
          value={text}
          onChange={(e) => {
            setText(e.target.value)
            setChosen(null) // الكتابة من جديد تعني "ابحث من جديد"
          }}
          className="h-13 rounded-2xl border-2 border-brand bg-card px-3.5 text-base"
        />
      </div>

      {chosen === null && typed && (
        <>
          {search.isFetching && <p role="status" className="text-sm text-muted">Searching…</p>}

          {results.length > 0 && (
            <ul className="rounded-2xl border border-line bg-card">
              {results.map((p) => (
                <li key={p.id} className="border-b border-line last:border-b-0">
                  <button
                    type="button"
                    onClick={() => choose(p)}
                    className="flex min-h-14 w-full items-center gap-3 px-4 py-2 text-left"
                  >
                    <span className="flex flex-1 flex-col">
                      <span className="text-base font-semibold">{p.name}</span>
                      <span className="text-[13px] text-muted">
                        {[p.category, p.default_unit && `usually in ${p.default_unit}`]
                          .filter(Boolean)
                          .join(' · ') || 'No details yet'}
                      </span>
                    </span>
                    <span className="text-sm font-semibold text-brand">Select</span>
                  </button>
                </li>
              ))}
            </ul>
          )}

          {search.isSuccess && results.length === 0 && (
            <p className="text-sm text-muted">No product matches "{term.trim()}" yet.</p>
          )}

          <div className="flex flex-col gap-1.5 rounded-2xl bg-brand-soft p-4">
            <span className="text-[15px] font-semibold text-brand-dark">Not what you meant?</span>
            <span className="text-[13px] leading-snug text-[#33453b]">
              Pick an existing product when you can. A new product starts with no history, and a
              duplicate splits one product's history in two.
            </span>
            <button
              type="button"
              onClick={onCreateNew}
              disabled={createProduct.isPending || search.isFetching}
              className="mt-1 min-h-11 text-left text-[15px] font-semibold text-brand-dark disabled:opacity-60"
            >
              {createProduct.isPending ? 'Creating…' : `Create "${text.trim()}" as a new product`}
            </button>
          </div>
        </>
      )}

      {/* ---- الخطوة 2: كم؟ ---- */}
      {chosen !== null && (
        <form onSubmit={onSubmit} className="flex flex-col gap-4">
          <div className="rounded-2xl border border-line bg-card px-4 py-3">
            <span className="text-base font-semibold">{chosen.name}</span>
          </div>

          <div className="flex gap-3">
            <div className="flex flex-1 flex-col gap-1.5">
              <label htmlFor="qty" className="text-[13px] text-muted">Amount</label>
              <input
                id="qty"
                inputMode="decimal"
                required
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                className="h-12 rounded-xl border border-field bg-card px-3.5 text-base"
              />
            </div>
            <div className="flex flex-1 flex-col gap-1.5">
              <label htmlFor="unit" className="text-[13px] text-muted">Unit</label>
              <select
                id="unit"
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
                className="h-12 rounded-xl border border-field bg-card px-2.5 text-base"
              >
                {UNITS.map((u) => (
                  <option key={u} value={u}>{u}</option>
                ))}
              </select>
            </div>
          </div>

          <button
            type="submit"
            disabled={addItem.isPending}
            className="h-13 rounded-2xl bg-brand text-base font-semibold text-white disabled:opacity-60"
          >
            {addItem.isPending ? 'Adding…' : 'Add to list'}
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