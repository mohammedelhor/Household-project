/**
 * A small "English" / "العربية" button for screens shown BEFORE sign-in (the
 * login page has no Settings tab, so without this a person who opened the app
 * in the wrong language could not change it). It offers the OTHER language,
 * written in its own script.
 */
import { LOCALE_NAMES, LOCALES } from '../i18n/locale'
import { useLocale } from '../i18n/LocaleProvider'

export default function LanguageLink() {
  const { locale, setLocale, t } = useLocale()
  const other = LOCALES.find((l) => l !== locale) ?? 'en'
  return (
    <button
      type="button"
      lang={other}
      aria-label={t.language.title}
      onClick={() => setLocale(other)}
      className="min-h-11 self-center px-3 text-sm font-semibold text-brand"
    >
      {LOCALE_NAMES[other]}
    </button>
  )
}
