/**
 * Keyboard focus inside a modal (the "Not needed" sheet).
 *
 * WHY: a modal says "finish this first". For a keyboard or screen-reader user
 * that is only true if Tab stays INSIDE the modal, and if, when it closes,
 * focus goes back to the button that opened it (otherwise they restart from
 * the top of the page).
 */
import { useEffect, useState, type RefObject } from 'react'

/**
 * Which element gets focus after Tab (or Shift+Tab) among `total` focusable
 * elements, when the current one is at `current` (-1 = focus is outside).
 * It WRAPS: Tab on the last goes to the first, Shift+Tab on the first to the last.
 * Plain arithmetic, so it is tested without a browser.
 */
export function nextFocusIndex(current: number, total: number, backwards: boolean): number {
  if (total <= 0) return -1
  if (current < 0) return backwards ? total - 1 : 0
  if (backwards) return current === 0 ? total - 1 : current - 1
  return current === total - 1 ? 0 : current + 1
}

const FOCUSABLE = 'button:not([disabled]), a[href], input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])'

/** Keep Tab inside `ref` while it is mounted, and restore focus when it unmounts. */
export function useFocusTrap(ref: RefObject<HTMLElement | null>): void {
  // Who had focus (the button that opened the modal)? It MUST be read during the
  // first render: by the time an effect runs, the modal's own `autoFocus`
  // button has already taken the focus and we would "restore" to that one.
  const [opener] = useState(() => (document.activeElement instanceof HTMLElement ? document.activeElement : null))

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key !== 'Tab' || !ref.current) return
      const items = [...ref.current.querySelectorAll<HTMLElement>(FOCUSABLE)]
      const index = items.indexOf(document.activeElement as HTMLElement)
      const next = nextFocusIndex(index, items.length, event.shiftKey)
      if (next >= 0) {
        event.preventDefault()
        items[next].focus()
      }
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
      // The opener may have left the page (its card was just dismissed): only restore if it is still there.
      if (opener && opener.isConnected) opener.focus()
    }
  }, [ref, opener])
}