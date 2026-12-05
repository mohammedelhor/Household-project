/**
 * The bottom sheet that opens from "Not needed" on a suggestion.
 * Its choices and wording come from features/suggestions/feedback.ts.
 *
 * Accessibility: it is a modal dialog (role="dialog" aria-modal), the first
 * choice takes focus when it opens, Tab stays inside it (lib/focusTrap.ts) and
 * focus returns to where it was when it closes, Escape and a tap on the dim
 * background close it, and every button is at least 44 px tall.
 */
import { useEffect, useRef } from 'react'
import type { FeedbackAction, ShoppingListSummary, Suggestion } from '../api/types'
import { errorText } from '../i18n/errors'
import { shownName } from '../features/products/names'
import { useLocale } from '../i18n/LocaleProvider'
import { useFocusTrap } from '../lib/focusTrap'
import { feedbackOptions, feedbackRequest } from '../features/suggestions/feedback'
import { useAnswerSuggestion } from '../features/suggestions/feedbackApi'

export default function NotNeededSheet({
  suggestion,
  lists,
  onClose,
  onAnswered,
}: {
  suggestion: Suggestion
  lists: ShoppingListSummary[]
  onClose: () => void
  /** called once the server accepted the answer */
  onAnswered: (action: FeedbackAction) => void
}) {
  const { t, locale } = useLocale()
  const answer = useAnswerSuggestion()
  const dialogRef = useRef<HTMLDivElement>(null)
  useFocusTrap(dialogRef)
  const options = feedbackOptions(suggestion, lists, t)

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  function choose(action: FeedbackAction) {
    answer.mutate(feedbackRequest(suggestion, action, lists), {
      onSuccess: () => onAnswered(action),
    })
  }

  return (
    <>
      <div className="fixed inset-0 z-40 bg-ink/45" onClick={onClose} aria-hidden="true" />
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="not-needed-title"
        className="fixed inset-x-0 bottom-0 z-50 mx-auto flex max-w-md flex-col gap-2.5 rounded-t-[20px] md:max-w-lg bg-ground px-5 pb-6 pt-3"
      >
        <div className="mb-1.5 h-1 w-10 self-center rounded-full bg-field" aria-hidden="true" />
        <h2 id="not-needed-title" className="text-lg font-bold">
          {t.feedback.title(shownName(suggestion))}
        </h2>
        <p className="mb-1 text-[13px] leading-snug text-muted">
          {t.feedback.intro}
        </p>

        {options.map((option, index) => (
          <button
            key={option.action}
            type="button"
            autoFocus={index === 0}
            disabled={answer.isPending}
            onClick={() => choose(option.action)}
            className="flex min-h-15 flex-col items-start gap-0.5 rounded-xl border border-line bg-card px-3.5 py-2.5 text-start disabled:opacity-60"
          >
            <span className={`text-[15px] font-semibold ${option.danger ? 'text-danger' : ''}`}>
              {option.title}
            </span>
            <span className="text-[12.5px] leading-snug text-muted">{option.hint}</span>
          </button>
        ))}

        {answer.isError && (
          <p role="alert" className="rounded-lg bg-danger-soft px-3 py-2.5 text-sm text-danger">
            {errorText(answer.error, t, locale)}
          </p>
        )}

        <button
          type="button"
          onClick={onClose}
          className="mt-1 min-h-12 rounded-xl border border-line bg-card text-[15px] font-semibold"
        >
          {t.common.cancel}
        </button>
      </div>
    </>
  )
}
