/**
 * Is the browser online right now? Updates by itself when the connection
 * comes or goes (the browser's `online` / `offline` events).
 *
 * WHY: while offline, React Query PAUSES requests instead of failing them
 * (a tap on "purchased" is kept and sent when the network returns). That is
 * good, but silent: the screen must say so, or the person taps again and
 * wonders why nothing moved. This hook feeds the "You're offline" banner.
 *
 * useSyncExternalStore is React's tool for reading something that lives
 * outside React (here: navigator.onLine) without tearing or stale values.
 */
import { useSyncExternalStore } from 'react'

function subscribe(onChange: () => void): () => void {
  window.addEventListener('online', onChange)
  window.addEventListener('offline', onChange)
  return () => {
    window.removeEventListener('online', onChange)
    window.removeEventListener('offline', onChange)
  }
}

export function useOnline(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => navigator.onLine,
    () => true, // server render / tests: assume online
  )
}