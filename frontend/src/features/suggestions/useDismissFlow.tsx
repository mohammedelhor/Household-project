/**
 * Everything a screen needs to offer "Not needed" in ONE place, so Home and
 * Suggestions behave identically:
 *
 *     const flow = useDismissFlow(myLists)
 *     ... <button onClick={() => flow.open(suggestion)}>Not needed</button> ...
 *     {flow.ui}          // the bottom sheet + the confirmation message
 *
 * After an answer a message appears; for "not now" / "stop suggesting" it has
 * an Undo (which sends "resume"), for "bought elsewhere" it has none because
 * a recorded purchase is history.
 */
import { useState, type ReactNode } from 'react'
import type { FeedbackRequest, ShoppingListSummary, Suggestion } from '../../api/types'
import NotNeededSheet from '../../components/NotNeededSheet.tsx'
import Toast from '../../components/Toast.tsx'
import { useLocale } from '../../i18n/LocaleProvider'
import { shownName } from '../products/names'
import { canUndo, confirmation, feedbackRequest } from './feedback'
import { useAnswerSuggestion } from './feedbackApi'

interface ToastState {
  message: string
  undo: FeedbackRequest | null
}

export function useDismissFlow(lists: ShoppingListSummary[]): {
  open: (s: Suggestion) => void
  ui: ReactNode
} {
  const { t } = useLocale()
  const [target, setTarget] = useState<Suggestion | null>(null)
  const [toast, setToast] = useState<ToastState | null>(null)
  const answer = useAnswerSuggestion()

  const ui = (
    <>
      {target !== null && (
        <NotNeededSheet
          suggestion={target}
          lists={lists}
          onClose={() => setTarget(null)}
          onAnswered={(action) => {
            setToast({
              message: confirmation(action, shownName(target), t),
              undo: canUndo(action) ? feedbackRequest(target, 'resume', lists) : null,
            })
            setTarget(null)
          }}
        />
      )}
      {toast !== null && (
        <Toast
          message={toast.message}
          actionLabel={toast.undo ? t.common.undo : undefined}
          onAction={() => {
            if (toast.undo) {
            // If the undo fails the person must hear it: otherwise they believe
           // the suggestion is back when it is not.
           answer.mutate(toast.undo, {
             onError: () =>
               setToast({
                 message: t.feedback.undoFailed,
                 undo: null,
              }),
          })
        }
        setToast(null)
      }}
          onClose={() => setToast(null)}
        />
      )}
    </>
  )

  return { open: setTarget, ui }
}