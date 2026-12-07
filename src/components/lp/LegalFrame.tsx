import { useEffect, useState, type ReactNode } from 'react'
import '@fontsource-variable/inter'
import '../../styles/gd.css'
import '../../styles/gm.css'
import '../../styles/g.css'
import '../../styles/lp.css'
import { useMedia, useTheme } from '../../lib/g/useLanding'
import { track } from '../../lib/analytics'
import { useApp } from '../../state/app'
import { GAuth } from '../g/shared'
import { I, MkFoot, MkNav } from './Chrome'
import { useNavigate } from 'react-router-dom'
import { Shell } from '../Shell'
import { hasStoredSession } from '../../lib/util'

// Terms and Privacy. Signed out, in the marketing site's frame; signed in, inside the app, so reading them never
// drops someone out of the product.

export type LegalSection = { id: string; title: string; body: ReactNode }

type LegalProps = { title: string; eyebrow: string; heading: string; intro: ReactNode; summary?: string[]; sections: LegalSection[]; after?: ReactNode }

export function LegalFrame(props: LegalProps) {
  const { user, ready } = useApp()
  if (user || (!ready && hasStoredSession())) return <Shell><AppLegal {...props} /></Shell>
  return <MarketingLegal {...props} />
}

function AppLegal({ heading, intro, summary, sections, after }: LegalProps) {
  return (
    <div className="page legal-app">
      <header className="page-head"><h1>{heading}</h1></header>
      <div className="la-intro">{intro}</div>
      {summary && <ul className="la-summary" aria-label="The short version">{summary.map((s) => <li key={s}><I n="check" s={16} />{s}</li>)}</ul>}
      <article className="la-prose">
        {sections.map((s) => <section key={s.id} id={s.id}><h2>{s.title}</h2>{s.body}</section>)}
        {after}
      </article>
    </div>
  )
}

function MarketingLegal({ title, eyebrow, heading, intro, summary, sections, after }: LegalProps) {
  const [theme, toggleTheme] = useTheme()
  const mobile = useMedia('(max-width: 720px)')
  const [authOpen, setAuthOpen] = useState(false)
  const [active, setActive] = useState(sections[0]?.id)
  const { user } = useApp()
  const nav = useNavigate()

  useEffect(() => { window.scrollTo(0, 0); document.title = `${title} | ProductRez` }, [title])
  useEffect(() => {
    const prev = document.body.style.background
    document.body.style.background = theme === 'dark' ? '#0e0f12' : '#ffffff'
    return () => { document.body.style.background = prev }
  }, [theme])
  // Highlight the section being read in the contents list.
  useEffect(() => {
    const els = sections.map((s) => document.getElementById(s.id)).filter((e): e is HTMLElement => !!e)
    const io = new IntersectionObserver((es) => {
      const v = es.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0]
      if (v) setActive(v.target.id)
    }, { rootMargin: '-80px 0px -65% 0px' })
    els.forEach((e) => io.observe(e))
    return () => io.disconnect()
  }, [sections])

  const jump = (id: string) => (e: React.MouseEvent) => {
    e.preventDefault()
    const el = document.getElementById(id)
    if (!el) return
    const top = el.getBoundingClientRect().top + window.scrollY - 88
    window.scrollTo({ top, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
    history.replaceState(null, '', `#${id}`)
  }
  const signIn = () => { if (user) return nav('/score'); track('auth_opened', { source: 'legal_nav' }); setAuthOpen(true) }

  return (
    <div className="lp" data-theme={theme}>
      <a href="#main" className="sr-only">Skip to content</a>
      <MkNav theme={theme} toggleTheme={toggleTheme} onSignIn={signIn} />
      <main id="main">
        <section className="lpd-hero">
          <div className="lp-wrap">
            <span className="lpl-eyebrow">{eyebrow}</span>
            <h1>{heading}</h1>
            <div className="lpd-intro">{intro}</div>
            {summary && (
              <ul className="lpd-summary" aria-label="The short version">
                {summary.map((s) => <li key={s}><I n="check" s={16} />{s}</li>)}
              </ul>
            )}
          </div>
        </section>
        <section className="lpd-body">
          <div className="lp-wrap lpd-grid">
            <nav className="lpd-toc" aria-label="On this page">
              <span>On this page</span>
              {sections.map((s) => <a key={s.id} href={`#${s.id}`} onClick={jump(s.id)} aria-current={active === s.id ? 'true' : undefined}>{s.title}</a>)}
            </nav>
            <article className="lpd-prose">
              {sections.map((s) => <section key={s.id} id={s.id}><h2>{s.title}</h2>{s.body}</section>)}
              {after}
            </article>
          </div>
        </section>
      </main>
      <MkFoot theme={theme} toggleTheme={toggleTheme} />
      <div className={(mobile ? 'gm' : 'gd') + ' lp-layer'} data-theme={theme}>
        <GAuth theme={theme} open={authOpen} title="Sign in to ProductRez" onClose={() => setAuthOpen(false)} onDone={() => { setAuthOpen(false); nav('/score') }} />
      </div>
    </div>
  )
}
