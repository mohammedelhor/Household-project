/** The frame around the signed-in screens: page on top, tab bar at the bottom. */
import { NavLink, Outlet } from 'react-router-dom'
import { useLocale } from '../i18n/LocaleProvider'
import { useOnline } from '../lib/useOnline'


const linkBase =
  'flex min-h-12 min-w-16 flex-col items-center justify-center gap-1 text-xs'

function tabClass({ isActive }: { isActive: boolean }): string {
  return `${linkBase} ${isActive ? 'font-semibold text-brand' : 'font-medium text-muted'}`
}

export default function AppShell() {
  const online = useOnline()
  const { t } = useLocale()
  // One column that grows with the screen: phone width up to 448px, then 672px
  // (tablet), then 768px (laptop). Text lines stay readable instead of
  // stretching across a wide monitor.
  return (
    <div className="mx-auto flex min-h-screen max-w-md flex-col md:max-w-2xl lg:max-w-3xl">
      {/* Shown only while offline. Taps made now are kept and sent when the
          connection returns, so the message says exactly that. */}
      {!online && (
        <div role="status" className="bg-[#fbefd5] px-5 py-2 text-center text-[13px] font-medium text-[#5c3b00] print:hidden">
          {t.offline}
        </div>
      )}
      <div className="flex-1 pb-24 md:pb-10">
        <Outlet />
      </div>

      {/* Phone: fixed to the bottom, same width as the page (thumb reach).
          Tablet/laptop (md+): a normal bar at the TOP (`md:order-first` moves it
          before the page, `md:static` stops it floating), because a tab bar
          stuck to the bottom of a big screen is far from everything. */}
      <nav
        aria-label={t.nav.label}
        className="fixed inset-x-0 bottom-0 mx-auto flex h-19 max-w-md items-center justify-around border-t border-line bg-card px-3 md:static md:order-first md:h-16 md:max-w-none md:border-t-0 md:border-b print:hidden"
      >
        <NavLink to="/" end className={tabClass}>
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" /></svg>
          {t.nav.home}
        </NavLink>
        <NavLink to="/suggestions" className={tabClass}>
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>
          {t.nav.suggestions}
        </NavLink>
        <NavLink to="/lists" className={tabClass}>
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M8 6h12M8 12h12M8 18h12M3.5 6h.01M3.5 12h.01M3.5 18h.01" /></svg>
          {t.nav.lists}
        </NavLink>
        <NavLink to="/household" className={tabClass}>
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6M16 4.8a3.5 3.5 0 0 1 0 6.4M18 14.4c2.2.7 3.5 2.6 3.5 5.6" /></svg>
          {t.nav.household}
        </NavLink>
        <NavLink to="/settings" className={tabClass}>
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="8" r="4" /><path d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7" /></svg>
          {t.nav.settings}
        </NavLink>
      </nav>
    </div>
  )
}
