import type { Locale } from '../i18n/locale'

/**
 * Add `lang=<locale>` to an API path, with `?` or `&` as needed.
 *
 * The server uses it ONLY to choose which name to show (`display_name`); it
 * never changes what is found. One function, so no screen builds this by hand.
 */
export function withLang(path: string, locale: Locale): string {
  return `${path}${path.includes('?') ? '&' : '?'}lang=${locale}`
}
