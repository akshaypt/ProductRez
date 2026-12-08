import { Fragment, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { CheckoutResultHost } from '../lib/useCheckout'
import { NavLink, Navigate, Outlet, Link, useLocation } from 'react-router-dom'
import { useApp } from '../state/app'
import { Icon } from './Icon'
import { NavIcon, type NavIconName } from './NavIcon'
import { ProBadge } from './ProBadge'
import { LogoMark, Wordmark } from './Logo'
import { AuthModal } from './AuthModal'
import { InstallPrompt } from './InstallPrompt'
import { Onboarding } from './Onboarding'
import { Notifications } from './Notifications'
import { CommandPalette } from './CommandPalette'
import { formatDate, hasStoredSession } from '../lib/util'
import { lazy, Suspense } from 'react'
import { PageLoader } from './Loader'
import { prerenderDone } from '../lib/prerender'

const LibraryPublic = lazy(() => import('./lp/LibraryPublic'))

const TITLES: Record<string, string> = { '/pricing': 'Plans', '/account': 'Account', '/terms': 'Terms', '/privacy': 'Privacy' }

const NAV: { to: string; label: string; icon: NavIconName; paid: boolean }[] = [
  { to: '/score', label: 'Resume Score', icon: 'score', paid: false },
  { to: '/writer', label: 'Resume Builder', icon: 'builder', paid: true },
  { to: '/jobs', label: 'Early Access Jobs', icon: 'jobs', paid: true },
  { to: '/learn', label: 'PM Library', icon: 'library', paid: false },
]

// Short labels for the mobile tab bar, where five fit side by side.
const TAB: Record<string, string> = { '/score': 'Score', '/writer': 'Builder', '/jobs': 'Jobs', '/learn': 'Library', '/account': 'Account' }

const SIDE_KEY = 'pr.sidebar'

/** "jane.doe.01@…" → "JD": up to two initials from the parts of the email name. */
const initials = (email: string) => {
  const parts = (email.split('@')[0] ?? '').split(/[._\-+\d]+/).filter(Boolean)
  return ((parts[0]?.[0] ?? email[0] ?? 'U') + (parts[1]?.[0] ?? '')).toUpperCase()
}
function readCollapsed() { try { return localStorage.getItem(SIDE_KEY) === 'mini' } catch { return false } }

function useOnline() {
  const [on, setOn] = useState(navigator.onLine)
  useEffect(() => {
    const a = () => setOn(true)
    const b = () => setOn(false)
    window.addEventListener('online', a)
    window.addEventListener('offline', b)
    return () => {
      window.removeEventListener('online', a)
      window.removeEventListener('offline', b)
    }
  }, [])
  return on
}

// children: a page rendered outside the app's routes (Terms, Privacy) that a signed-in person should still read in the app.
export function Shell({ children }: { children?: ReactNode } = {}) {
  const { user, openAuth, api, toasts, ready, shown } = useApp()
  // The frame draws the remembered person and plan until the account has loaded (see `shown`); unknown draws nothing in their place.
  const me = shown?.user ?? null
  const ent = shown?.ent ?? { active: false, plan: 'none' as const, expiresAt: null }
  const known = !!shown
  const online = useOnline()
  const loc = useLocation()
  const [cmd, setCmd] = useState(false)
  // Bars that sit on the tab bar (Builder dock, start bar, toasts) read its real height, which grows with the phone's text size.
  const tabbar = useRef<HTMLElement>(null)
  useEffect(() => {
    const el = tabbar.current
    if (!el || typeof ResizeObserver !== 'function') return
    const set = () => document.documentElement.style.setProperty('--tabbar-h', `${el.offsetHeight}px`)
    set()
    const ro = new ResizeObserver(set)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const [collapsed, setCollapsed] = useState(readCollapsed)
  const toggleSide = () => setCollapsed((c) => { try { localStorage.setItem(SIDE_KEY, c ? 'full' : 'mini') } catch { /* private mode */ } return !c })
  const pageTitle = NAV.find((n) => loc.pathname.startsWith(n.to))?.label ?? TITLES[loc.pathname] ?? 'ProductRez'
  // The app, plans included, is for signed-in people. Scoring starts on the home page.
  // The PM Library is the exception: it is free and public.
  const isPublic = loc.pathname.startsWith('/learn')
  // A visitor with no saved sign-in can be sent home at once, without first drawing the app's frame.
  const signedOutGate = !isPublic && !user && (ready || !hasStoredSession())
  const visitor = !user && (ready || !hasStoredSession())
  // Visitors get the library in the marketing site's frame, which sets its own title and scroll position.
  const publicView = isPublic && visitor
  useEffect(() => {
    if (publicView) return
    window.scrollTo(0, 0)
    document.title = `${pageTitle} | ProductRez`
  }, [loc.pathname, pageTitle, publicView])
  // The app's frame replaces a prerendered public page (a signed-in person opening /learn), see lib/prerender.ts.
  useLayoutEffect(() => { if (!publicView && !signedOutGate) prerenderDone() }, [publicView, signedOutGate])
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setCmd((c) => !c)
      }
    }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [])
  const planLabel = ent.active ? (ent.plan === 'lifetime' ? 'Lifetime access' : `Until ${formatDate(ent.expiresAt)}`) : 'Free plan'
  if (signedOutGate) return <Navigate to="/" replace />
  // Visitors get the library in the marketing site's frame; signing in swaps to the app frame on the same URL.
  if (publicView) return <Suspense fallback={null}><LibraryPublic /></Suspense>
  return (
    <>
      <a className="skip-link" href="#main">Skip to content</a>
      {!online && <div className="offline">You’re offline. Your resume edits are saved on this device.</div>}
      <div className="shell">
        <aside className={'side' + (collapsed ? ' mini' : '')} aria-label="Primary">
          <div className="side-head">
            {/* Collapsed, the logo is the expand button (it turns into the panel icon on hover), so the icons below never move. */}
            {collapsed ? (
              <button type="button" className="side-brand side-open" onClick={toggleSide} aria-label="Expand sidebar">
                <span className="side-logo"><LogoMark size={28} /></span><span className="side-open-ic"><NavIcon name="sidebar" size={20} weight="bold" /></span>
                <span className="tip">Expand</span>
              </button>
            ) : (<>
              <Link to="/score" className="side-brand" aria-label="ProductRez home"><LogoMark size={28} /><span className="side-word"><Wordmark size={26} /></span></Link>
              <button type="button" className="side-toggle" onClick={toggleSide} aria-label="Collapse sidebar" title="Collapse sidebar"><NavIcon name="sidebar" size={20} weight="bold" /></button>
            </>)}
          </div>
          <nav className="side-nav">
            {NAV.map((n, i) => (
              <Fragment key={n.to}>
                <NavLink to={n.to} className={({ isActive }) => 'side-item' + (isActive ? ' on' : '')}>
                  <NavIcon name={n.icon} size={22} weight="bold" /><span className="side-txt">{n.label}</span>
                  {n.paid && known && !ent.active && <span className="side-pro side-txt">Pro</span>}
                  <span className="tip">{n.label}</span>
                </NavLink>
                {/* the score is home base; the tools it leads to sit below a hairline */}
                {i === 0 && <hr className="side-sep" />}
              </Fragment>
            ))}
          </nav>
          <div className="side-fill" />
          {me && !ent.active && (
            <Link to="/pricing" className="side-item side-up"><NavIcon name="upgrade" size={22} weight="fill" /><span className="side-txt">Upgrade to Pro</span><span className="tip">Upgrade to Pro</span></Link>
          )}
          {!known ? <span className="side-me side-ph" aria-hidden="true" /> : me ? (
            <NavLink to="/account" className={({ isActive }) => 'side-me' + (isActive ? ' on' : '')}>
              <span className={`side-av${ent.active ? ' is-pro' : ''}`} aria-hidden="true">{initials(me.email)}</span>
              <span className="side-who side-txt"><b>Account{ent.active && <ProBadge />}</b><small>{__DEMO__ ? 'Demo mode' : planLabel}</small></span>
              <span className="tip">Account</span>
            </NavLink>
          ) : (
            <button type="button" className="side-item" onClick={() => openAuth()}><NavIcon name="account" size={22} weight="bold" /><span className="side-txt">Sign in</span><span className="tip">Sign in</span></button>
          )}
        </aside>
        <div className="shell-main">
          <header className="topbar">
            <Link to="/score" className="topbar-logo" aria-label="ProductRez home"><LogoMark size={28} /><Wordmark size={24} /></Link>
            <div className="topbar-end">
              {me && <Notifications />}
              {!known ? <span className="topbar-ph" aria-hidden="true" /> : me ? (!ent.active ? <Link to="/pricing" className="topbar-up"><NavIcon name="upgrade" size={15} weight="fill" />Upgrade</Link> : <Link to="/account" className="topbar-pro" aria-label="Your Pro plan"><ProBadge size="md" /></Link>) : <button className="btn sm" onClick={() => openAuth()}>Sign in</button>}
            </div>
          </header>
          {/* The bell sits on the page title row, level with the logo, inside the same column as the page. */}
          {me && <div className="deskbar"><div className="deskbar-in"><Notifications /></div></div>}
          <main className="main" id="main" key={loc.pathname}>
            {children ?? <Suspense fallback={<PageLoader />}><Outlet /></Suspense>}
          </main>
        </div>
      </div>
      <nav className="tabbar" aria-label="Primary mobile" ref={tabbar}>
        {[...NAV, { to: '/account', label: 'Account', icon: 'account' as NavIconName, paid: false }].map((n) => (
          <NavLink key={n.to} to={n.to} className={({ isActive }) => (isActive ? 'on' : '')}>
            {({ isActive }) => (<>
              <span className="tab-pill"><NavIcon name={n.icon} size={24} weight={isActive ? 'fill' : 'regular'} /></span>
              <span className="tab-lbl">{TAB[n.to] ?? n.label}</span>
            </>)}
          </NavLink>
        ))}
      </nav>
      <AuthModal />
      <CommandPalette open={cmd} onClose={() => setCmd(false)} />
      <Onboarding />
      <InstallPrompt />
      <CheckoutResultHost />
      <div className="toasts" role="status" aria-live="polite">
        {toasts.map((t) => <div key={t.id} className={`toast ${t.kind === 'err' ? 'err' : ''}`}>{t.msg}</div>)}
      </div>
    </>
  )
}
