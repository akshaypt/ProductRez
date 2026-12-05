import { useEffect, useState } from 'react'
import { CheckoutResultHost } from '../lib/useCheckout'
import { NavLink, Navigate, Outlet, Link, useLocation } from 'react-router-dom'
import { useApp } from '../state/app'
import { Icon } from './Icon'
import { NavIcon, type NavIconName } from './NavIcon'
import { LogoMark, Wordmark } from './Logo'
import { AuthModal } from './AuthModal'
import { InstallPrompt } from './InstallPrompt'
import { Onboarding } from './Onboarding'
import { Notifications } from './Notifications'
import { CommandPalette } from './CommandPalette'
import { formatDate, hasStoredSession } from '../lib/util'
import { lazy, Suspense } from 'react'

const LibraryPublic = lazy(() => import('./lp/LibraryPublic'))

const TITLES: Record<string, string> = { '/pricing': 'Plans', '/account': 'Account' }

const NAV: { to: string; label: string; icon: NavIconName; paid: boolean }[] = [
  { to: '/score', label: 'Resume Score', icon: 'score', paid: false },
  { to: '/writer', label: 'Resume Builder', icon: 'builder', paid: true },
  { to: '/jobs', label: 'Early Access Jobs', icon: 'jobs', paid: true },
  { to: '/learn', label: 'PM Library', icon: 'library', paid: false },
]

// Short labels for the mobile tab bar, where five fit side by side.
const TAB: Record<string, string> = { '/score': 'Score', '/writer': 'Builder', '/jobs': 'Jobs', '/learn': 'Library', '/account': 'Account' }

const SIDE_KEY = 'pr.sidebar'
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

export function Shell() {
  const { user, ent, openAuth, api, toasts, ready } = useApp()
  const online = useOnline()
  const loc = useLocation()
  const [cmd, setCmd] = useState(false)
  const [collapsed, setCollapsed] = useState(readCollapsed)
  const toggleSide = () => setCollapsed((c) => { try { localStorage.setItem(SIDE_KEY, c ? 'full' : 'mini') } catch { /* private mode */ } return !c })
  const pageTitle = NAV.find((n) => loc.pathname.startsWith(n.to))?.label ?? TITLES[loc.pathname] ?? 'ProductRez'
  useEffect(() => {
    window.scrollTo(0, 0)
    document.title = `${pageTitle} | ProductRez`
  }, [loc.pathname, pageTitle])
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
  // The app, plans included, is for signed-in people. Scoring starts on the home page.
  // The PM Library is the exception: it is free and public.
  const isPublic = loc.pathname.startsWith('/learn')
  const signedOutGate = ready && !user && !isPublic
  const visitor = !user && (ready || !hasStoredSession())
  const planLabel = ent.active ? (ent.plan === 'lifetime' ? 'Lifetime' : `Pro until ${formatDate(ent.expiresAt)}`) : 'Free plan'
  if (signedOutGate) return <Navigate to="/" replace />
  // Visitors get the library in the marketing site's frame; signing in swaps to the app frame on the same URL.
  if (isPublic && visitor) return <Suspense fallback={null}><LibraryPublic /></Suspense>
  return (
    <>
      <a className="skip-link" href="#main">Skip to content</a>
      {!online && <div className="offline">You’re offline. Your resume edits are saved on this device.</div>}
      <div className="shell">
        <aside className={'side' + (collapsed ? ' mini' : '')} aria-label="Primary">
          <div className="side-head">
            <Link to="/score" className="side-brand" aria-label="ProductRez home"><LogoMark size={28} /><span className="side-word"><Wordmark size={26} /></span></Link>
            <button type="button" className="side-toggle" onClick={toggleSide} aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}><NavIcon name="sidebar" size={20} /></button>
          </div>
          <nav className="side-nav">
            {NAV.map((n) => (
              <NavLink key={n.to} to={n.to} className={({ isActive }) => 'side-item' + (isActive ? ' on' : '')}>
                <NavIcon name={n.icon} size={20} /><span className="side-txt">{n.label}</span>
                {n.paid && !ent.active && <span className="side-pro side-txt">Pro</span>}
                <span className="tip">{n.label}</span>
              </NavLink>
            ))}
          </nav>
          <div className="side-fill" />
          {user && !ent.active && (
            <Link to="/pricing" className="side-up"><NavIcon name="upgrade" size={18} weight="fill" /><span className="side-txt">Upgrade to Pro</span><span className="tip">Upgrade to Pro</span></Link>
          )}
          {user ? (
            <NavLink to="/account" className={({ isActive }) => 'side-me' + (isActive ? ' on' : '')}>
              <span className="side-av" aria-hidden="true">{(user.email[0] ?? 'U').toUpperCase()}</span>
              <span className="side-who side-txt"><b>{user.email}</b><small>{api?.mode === 'demo' ? 'Demo mode' : planLabel}</small></span>
              <span className="tip">Account</span>
            </NavLink>
          ) : (
            <button type="button" className="side-item" onClick={() => openAuth()}><NavIcon name="account" size={20} /><span className="side-txt">Sign in</span><span className="tip">Sign in</span></button>
          )}
        </aside>
        <div className="shell-main">
          <header className="topbar">
            <Link to="/score" className="topbar-logo" aria-label="ProductRez home"><LogoMark size={28} /><Wordmark size={24} /></Link>
            <div className="topbar-end">
              {user && <Notifications />}
              {user ? (!ent.active ? <Link to="/pricing" className="topbar-up"><NavIcon name="upgrade" size={15} weight="fill" />Upgrade</Link> : <span className="topbar-pro">Pro</span>) : <button className="btn sm" onClick={() => openAuth()}>Sign in</button>}
            </div>
          </header>
          {user && <div className="deskbar"><Notifications /></div>}
          <main className="main" id="main" key={loc.pathname}>
            <Outlet />
          </main>
        </div>
      </div>
      <nav className="tabbar" aria-label="Primary mobile">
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
