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

// Terms and Privacy, in the marketing site's design. Signed out, with the marketing nav and footer; signed in, the same
// page inside the app (sidebar and all), so reading them never drops someone out of the product.

export type LegalSection = { id: string; title: string; body: ReactNode }

export type LegalProps = { title: string; eyebrow: string; heading: string; intro: ReactNode; summary?: string[]; sections: LegalSection[]; after?: ReactNode }

export function LegalFrame(props: LegalProps) {
  const { user, ready } = useApp()
  if (user || (!ready && hasStoredSession())) return <Shell><AppLegal {...props} /></Shell>
  return <MarketingLegal {...props} />
}

// The app's own theme, so the page matches the sidebar around it.
function useAppTheme(): 'light' | 'dark' {
  const { prefs } = useApp()
  const dark = useMedia('(prefers-color-scheme: dark)')
  return prefs.theme === 'system' ? (dark ? 'dark' : 'light') : prefs.theme
}

function AppLegal(props: LegalProps) {
  const theme = useAppTheme()
  useEffect(() => { document.title = `${props.title} | ProductRez` }, [props.title])
  return <div className="lp lp-inapp" data-theme={theme}><LegalBody {...props} /></div>
}

function LegalBody({ eyebrow, heading, intro, summary, sections, after }: LegalProps) {
  const [active, setActive] = useState(sections[0]?.id)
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

  return (
    <>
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
    </>
  )
}

function MarketingLegal(props: LegalProps) {
  const { title } = props
  const [theme, toggleTheme] = useTheme()
  const mobile = useMedia('(max-width: 720px)')
  const [authOpen, setAuthOpen] = useState(false)
  const { user } = useApp()
  const nav = useNavigate()

  useEffect(() => { window.scrollTo(0, 0); document.title = `${title} | ProductRez` }, [title])
  useEffect(() => {
    const prev = document.body.style.background
    document.body.style.background = theme === 'dark' ? '#0e0f12' : '#ffffff'
    return () => { document.body.style.background = prev }
  }, [theme])
  const signIn = () => { if (user) return nav('/score'); track('auth_opened', { source: 'legal_nav' }); setAuthOpen(true) }

  return (
    <div className="lp" data-theme={theme}>
      <a href="#main" className="sr-only">Skip to content</a>
      <MkNav theme={theme} toggleTheme={toggleTheme} onSignIn={signIn} />
      <main id="main"><LegalBody {...props} /></main>
      <MkFoot theme={theme} toggleTheme={toggleTheme} />
      <div className={(mobile ? 'gm' : 'gd') + ' lp-layer'} data-theme={theme}>
        <GAuth theme={theme} open={authOpen} title="Sign in to ProductRez" onClose={() => setAuthOpen(false)} onDone={() => { setAuthOpen(false); nav('/score') }} />
      </div>
    </div>
  )
}
