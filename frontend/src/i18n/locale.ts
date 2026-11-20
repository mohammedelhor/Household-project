/**
 * Language and direction: the small, pure rules (no React here, so they are
 * easy to test and the provider stays thin).
 *
 * WHY "locale" AND NOT JUST "language"
 * The same Arabic text can print its digits as 1 2 3 or ١ ٢ ٣ and its dates in
 * different calendars, depending on the locale tag we hand to Intl. We decide
 * those details ONCE, in `intlLocale`, instead of leaving them to each screen.
 */

export type Locale = 'en' | 'ar'

export const LOCALES: readonly Locale[] = ['en', 'ar']

/** Where the choice is remembered on this device (index.html reads the same key). */
export const LOCALE_STORAGE_KEY = 'hi.locale'

/**
 * Pick the language from the browser's preferences when the person has not
 * chosen one. Kept OFF while the Arabic screens are being translated one by
 * one: an Arabic phone would otherwise open a half-English app. Turn it on
 * when every screen has its Arabic text.
 */
export const AUTO_DETECT_LANGUAGE = false

/** Each language is always shown in ITS OWN script, so a person who cannot read
 *  the current language can still find theirs. */
export const LOCALE_NAMES: Record<Locale, string> = { en: 'English', ar: 'العربية' }

export function isLocale(value: unknown): value is Locale {
  return value === 'en' || value === 'ar'
}

/** Arabic reads right-to-left, English left-to-right. */
export function dirOf(locale: Locale): 'ltr' | 'rtl' {
  return locale === 'ar' ? 'rtl' : 'ltr'
}

/**
 * The language to start in: the saved choice wins; otherwise (only if
 * AUTO_DETECT_LANGUAGE is on) the first browser preference we support
 * ("ar-EG" counts as "ar"); otherwise English.
 */
export function detectLocale(
  saved: string | null,
  preferred: readonly string[],
  autoDetect: boolean = AUTO_DETECT_LANGUAGE,
): Locale {
  if (isLocale(saved)) return saved
  if (autoDetect) {
    for (const tag of preferred) {
      const primary = tag.toLowerCase().split('-')[0]
      if (isLocale(primary)) return primary
    }
  }
  return 'en'
}

/**
 * The tag handed to Intl (dates, numbers) for each language.
 *  - en: British style, like the app already used ("13 Nov").
 *  - ar: Arabic month names but WESTERN digits (1 2 3), the decision for the
 *    Gulf market. `-u-nu-latn` forces those digits. The region is the UAE on
 *    purpose: Saudi Arabia's default calendar is the Islamic one, which would
 *    print a date nobody expects next to a shopping list.
 */
export function intlLocale(locale: Locale): string {
  return locale === 'ar' ? 'ar-AE-u-nu-latn' : 'en-GB'
}
