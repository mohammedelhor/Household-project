/**
 * A password field with a "show / hide" button.
 *
 * WHY: on a phone keyboard people mistype long passwords (12+ characters here)
 * and cannot see what they typed. Showing it on demand removes the guesswork.
 * It is hidden again by default, and each field keeps its own state, so showing
 * one password never reveals another.
 *
 * The button is type="button" so pressing it never submits the form, and its
 * label says what pressing it WILL do (aria-pressed tells screen readers the state).
 * Text stays left-to-right (dir="ltr") like the plain fields; the button sits
 * on the END side (`end-*`), which flips by itself in Arabic.
 */
import { useState, type InputHTMLAttributes } from 'react'
import { useLocale } from '../i18n/LocaleProvider'

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'dir'>

export default function PasswordInput({ className = '', ...rest }: Props) {
  const { t } = useLocale()
  const [visible, setVisible] = useState(false)
  return (
    <div className="relative">
      <input
        {...rest}
        type={visible ? 'text' : 'password'}
        dir="ltr"
        // extra padding at the END so long text never runs under the button
        className={`${className} w-full pe-20`}
      />
      <button
        type="button"
        onClick={() => setVisible((v) => !v)}
        aria-pressed={visible}
        className="absolute inset-y-0 end-0 min-w-16 px-3 text-sm font-semibold text-brand"
      >
        {visible ? t.login.hide : t.login.show}
      </button>
    </div>
  )
}
