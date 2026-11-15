/** الإطار حول الشاشات بعد تسجيل الدخول: الصفحة في الأعلى، وشريط التبويبات في الأسفل. */
import { NavLink, Outlet } from 'react-router-dom'
import { useOnline } from '../lib/useOnline'

// min-w-16: خمسة تبويبات يجب أن تتسع في عرض الموبايل (390px) دون تزاحم
const linkBase =
  'flex min-h-12 min-w-16 flex-col items-center justify-center gap-1 text-xs'

function tabClass({ isActive }: { isActive: boolean }): string {
  return `${linkBase} ${isActive ? 'font-semibold text-brand' : 'font-medium text-muted'}`
}

export default function AppShell() {
  const online = useOnline()
  return (
    <div className="mx-auto flex min-h-screen max-w-md flex-col">
      {/* Shown only while offline. Taps made now are kept and sent when the
          connection returns, so the message says exactly that. */}
      {!online && (
        <div role="status" className="bg-[#fbefd5] px-5 py-2 text-center text-[13px] font-medium text-[#5c3b00] print:hidden">
          You're offline. Changes will be saved when you're back online.
        </div>
      )}
      <div className="flex-1 pb-24">
      <Outlet />
      </div>

      {/* مثبّت في الأسفل وبعرض الصفحة نفسه */}
      <nav
        aria-label="Main"
        className="fixed inset-x-0 bottom-0 mx-auto flex h-19 max-w-md items-center justify-around border-t border-line bg-card px-3 print:hidden"
      >
        <NavLink to="/" end className={tabClass}>
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" /></svg>
          Home
        </NavLink>
        <NavLink to="/suggestions" className={tabClass}>
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>
          Suggestions
        </NavLink>
        <NavLink to="/lists" className={tabClass}>
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M8 6h12M8 12h12M8 18h12M3.5 6h.01M3.5 12h.01M3.5 18h.01" /></svg>
          Lists
        </NavLink>
        <NavLink to="/household" className={tabClass}>
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6M16 4.8a3.5 3.5 0 0 1 0 6.4M18 14.4c2.2.7 3.5 2.6 3.5 5.6" /></svg>
          Household
        </NavLink>
        <NavLink to="/settings" className={tabClass}>
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="8" r="4" /><path d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7" /></svg>
          Settings
        </NavLink>
      </nav>
    </div>
  )
}