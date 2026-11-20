/**
 * The current language for the whole app.
 *
 * - Starts from the saved choice (see locale.ts for the rule).
 * - Keeps <html lang dir> in step with it: `dir="rtl"` is what mirrors the
 *   whole page (and what makes `start`/`end` classes and `rtl:` variants work).
 * - Remembers a change on this device.
 */
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import { dirOf, detectLocale, LOCALE_STORAGE_KEY, type Locale } from './locale'
import { MESSAGES, type Messages } from './messages'

interface LocaleValue {
  locale: Locale
  dir: 'ltr' | 'rtl'
  setLocale: (next: Locale) => void
  /** all the texts of the current language: `t.nav.home` */
  t: Messages
}

const LocaleContext = createContext<LocaleValue | null>(null)

/** Storage can throw (private windows, blocked site data): never let that break the app. */
function readSaved(): string | null {
  try {
    return localStorage.getItem(LOCALE_STORAGE_KEY)
  } catch {
    return null
  }
}

export function LocaleProvider({ children }: { children: ReactNode }) {
  // Read once, when the app starts (an initializer, not an effect: no flash of
  // the wrong language on the first render).
  const [locale, setLocaleState] = useState<Locale>(() =>
    detectLocale(readSaved(), navigator.languages ?? []),
  )

  // The page itself must know its language and direction: screen readers
  // pronounce with `lang`, and the browser mirrors layout with `dir`.
  useEffect(() => {
    document.documentElement.lang = locale
    document.documentElement.dir = dirOf(locale)
    // the browser tab / bookmark name follows the language too
    document.title = MESSAGES[locale].appName
  }, [locale])

  const setLocale = useCallback((next: Locale) => {
    setLocaleState(next)
    try {
      localStorage.setItem(LOCALE_STORAGE_KEY, next)
    } catch {
      /* not remembered, still works for this visit */
    }
  }, [])

  const value = useMemo<LocaleValue>(
    () => ({ locale, dir: dirOf(locale), setLocale, t: MESSAGES[locale] }),
    [locale, setLocale],
  )
  return <LocaleContext.Provider value={value}>{children}</LocaleContext.Provider>
}

// eslint-disable-next-line react-refresh/only-export-components -- the hook belongs with its provider
export function useLocale(): LocaleValue {
  const value = useContext(LocaleContext)
  if (value === null) throw new Error('useLocale must be used inside <LocaleProvider>')
  return value
}
