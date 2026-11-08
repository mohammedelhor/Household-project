/**
 * كيف تُصاغ الاقتراحات، في مكان واحد. قواعد docs/UI_CONTRACT.md:
 *  - التواريخ تقديرات ("likely") وليست "سينفد"؛
 *  - history_strength تلميح هادئ عن كمية التاريخ، لا نسبة ولا نجوم ولا "ثقة".
 */
import type { HistoryStrength, Suggestion } from '../../api/types'

function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? '' : 's'}`
}

/** نص الشارة الملونة: "2 days late" أو "In 3 days" أو "Today". */
export function statusLabel(s: Suggestion): string {
  const days = s.days_until
  if (s.status === 'unknown' || days === null) return 'Not enough history'
  if (days < 0) return `${plural(Math.abs(days), 'day')} late`
  if (days === 0) return 'Today'
  return `In ${plural(days, 'day')}`
}

/** ألوان الشارة حسب الحالة. الكلمات تحمل المعنى واللون مجرد مساعد. */
export function statusClasses(status: Suggestion['status']): string {
  switch (status) {
    case 'overdue':
      return 'bg-danger-soft text-danger'
    case 'due_soon':
      return 'bg-[#fbefd5] text-[#7a4e00]'
    default:
      return 'bg-[#ecEae3] text-[#455249]'
  }
}

/** التلميح الهادئ تحت الاقتراح. */
export function historyHint(strength: HistoryStrength): string {
  switch (strength) {
    case 'long':
      return 'Based on a long history'
    case 'moderate':
      return 'Based on a moderate history'
    case 'short':
      return 'Based on a short history'
    default:
      return 'Not enough history yet'
  }
}