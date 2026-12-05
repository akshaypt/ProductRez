import { useEffect, useState } from 'react'
import { CheckoutResultHost } from '../lib/useCheckout'
import { NavLink, Navigate, Outlet, Link, useLocation } from 'react-router-dom'
import { useApp } from '../state/app'
import { Icon, type IconName } from './Icon'
import { LogoMark } from './Logo'
import { AuthModal } from './AuthModal'
import { InstallPrompt } from './InstallPrompt'
import { Onboarding } from './Onboarding'
import { CommandPalette } from './CommandPalette'
import { formatDate, hasStoredSession } from '../lib/util'
import { lazy, Suspense } from 'react'

const LibraryPublic = lazy(() => import('./lp/LibraryPublic'))

const TITLES: Record<string, string> = { '/pricing': 'Plans', '/account': 'Account' }

const NAV: { to: string; label: string; icon: IconName; paid: boolean }[] = [
  { to: '/score', label: 'Resume Score', icon: 'score', paid: false },
  { to: '/writer', label: 'Resume Builder', icon: 'pen', paid: true },
  { to: '/jobs', label: 'Early Access Jobs', icon: 'briefcase', paid: true },
  { to: '/learn', label: 'PM Library', icon: 'book', paid: false },
]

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
  const idx = NAV.findIndex((n) => loc.pathname.startsWith(n.to))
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
        <aside className="rail" aria-label="Primary">
          <Link to="/score" className="logo" aria-label="ProductRez home"><LogoMark size={36} /></Link>
          <nav className="rail-nav">
            <span className="rail-ind" style={{ ['--y' as string]: `${Math.max(idx, 0) * 48}px`, opacity: idx < 0 ? 0 : 1 }} />
            {NAV.map((n) => (
              <NavLink key={n.to} to={n.to} className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`} aria-label={n.label}>
                <Icon name={n.icon} size={20} />
                {n.paid && !ent.active && <Icon name="lock" size={10} className="lock" />}
                <span className="lbl">{n.label}</span>
              </NavLink>
            ))}
          </nav>
          <div className="spacer" />
          <button className="nav-link" onClick={() => setCmd(true)} aria-label="Open command palette"><Icon name="filter" size={19} /><span className="lbl">Search <kbd>⌘K</kbd></span></button>
          {user && !ent.active && <Link to="/pricing" className="nav-link up" aria-label="Upgrade"><Icon name="zap" size={19} /><span className="lbl">Upgrade</span></Link>}
          {user ? (
            <Link to="/account" className="rail-avatar" aria-label="Account">{(user.email[0] ?? 'U').toUpperCase()}<span className="lbl">{user.email}<small>{planLabel}</small></span></Link>
          ) : (
            <button className="nav-link" onClick={() => openAuth()} aria-label="Sign in"><Icon name="user" size={19} /><span className="lbl">Sign in</span></button>
          )}
          {api?.mode === 'demo' && <span className="demo-dot" title="Demo mode: data stays in this browser" />}
        </aside>
        <div className="shell-main">
          <header className="topbar">
            <Link to="/score" aria-label="ProductRez home"><LogoMark size={30} /></Link>
            <b style={{ fontWeight: 500 }}>{pageTitle}</b>
            {user ? <Link to="/account" className="chip" style={{ textDecoration: 'none' }}>{ent.active ? 'Pro' : 'Free'}</Link> : <button className="btn sm" onClick={() => openAuth()}>Sign in</button>}
          </header>
          <main className="main" id="main" key={loc.pathname}>
            <Outlet />
          </main>
        </div>
      </div>
      <nav className="tabbar" aria-label="Primary mobile">
        {[...NAV, { to: '/account', label: 'Account', icon: 'user' as IconName, paid: false }].map((n) => (
          <NavLink key={n.to} to={n.to} className={({ isActive }) => (isActive ? 'active' : '')}>
            <Icon name={n.icon} size={22} />
            {n.label.replace('Resume ', '').replace('Early Access ', '').replace('PM ', '')}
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
