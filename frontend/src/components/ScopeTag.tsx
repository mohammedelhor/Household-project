/**
 * "You" or "Household": whose data this is.
 *
 * WHY A TAG ON EVERY CARD: a personal rhythm (what YOU buy) and a household
 * rhythm (what the home buys) are never mixed in the numbers, so the screen
 * must never let them LOOK mixed either. The words carry the meaning; the
 * colour only helps.
 */
import { useLocale } from '../i18n/LocaleProvider'

export default function ScopeTag({ scope }: { scope: 'user' | 'household' }) {
  const { t } = useLocale()
  const household = scope === 'household'
  return (
    <span
      className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
        household ? 'bg-[#dde8e0] text-brand-dark' : 'bg-[#ecEae3] text-[#455249]'
      }`}
    >
      {household ? t.scope.household : t.scope.you}
    </span>
  )
}
