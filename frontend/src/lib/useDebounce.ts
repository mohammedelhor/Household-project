import { useEffect, useState } from 'react'

/** يعيد `value` بعد أن يتوقف عن التغيّر لمدة `delayMs`.
 *  للبحث أثناء الكتابة: نسأل الخادم عندما يتوقف المستخدم لا عند كل حرف. */
export function useDebounce<T>(value: T, delayMs = 300): T {
  const [debounced, setDebounced] = useState(value)
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delayMs)
    return () => clearTimeout(timer) // حرف جديد يلغي المؤقت القديم
  }, [value, delayMs])
  return debounced
}