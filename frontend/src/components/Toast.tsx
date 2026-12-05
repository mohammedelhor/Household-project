/**
 * A short message at the bottom of the screen that goes away by itself,
 * optionally with one action (for example "Undo").
 *
 * It is announced to screen readers (role="status"), stays long enough to be
 * read and tapped (6 s), and its timer restarts when the message changes.
 */
import { useEffect, useRef } from 'react'

export default function Toast({
  message,
  actionLabel,
  onAction,
  onClose,
  durationMs = 6000,
  raised = false,
}: {
  message: string
  actionLabel?: string
  onAction?: () => void
  onClose: () => void
  durationMs?: number
  /** lift it above the floating "Add item" button on the list screen */
  raised?: boolean
}) {
  // Keep the newest onClose without restarting the timer on every render.
  const closeRef = useRef(onClose)
  useEffect(() => {
    closeRef.current = onClose
  })

  useEffect(() => {
    const timer = setTimeout(() => closeRef.current(), durationMs)
    return () => clearTimeout(timer)
  }, [message, durationMs])

  return (
    <div
      role="status"
      className={`fixed inset-x-4 z-30 mx-auto flex min-h-13 max-w-sm items-center gap-2 rounded-xl bg-ink py-1.5 ps-4 pe-1.5 text-sm leading-snug text-white shadow-lg ${raised ? 'bottom-42 md:bottom-8' : 'bottom-24 md:bottom-8'}`}
    >
      <span className="flex-1">{message}</span>
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="min-h-11 rounded-lg px-3.5 text-sm font-bold text-brand-soft"
        >
          {actionLabel}
        </button>
      )}
    </div>
  )
}
