import { useEffect, useLayoutEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import '@fontsource-variable/inter'
import '../styles/gd.css'
import '../styles/gm.css'
import '../styles/g.css'
import '../styles/lp.css'
import { useMedia, useTheme } from '../lib/g/useLanding'
import { useApp } from '../state/app'
import { track } from '../lib/analytics'
import { prerenderDone } from '../lib/prerender'
import { GAuth } from '../components/g/shared'
import { MkFoot, MkNav } from '../components/lp/Chrome'
import { PATHS } from '../components/lp/homeCopy'

// Any address the site doesn't have. The server answers it with a real 404 (404.html, written by scripts/prerender.ts from
// this page), so search engines drop the address instead of indexing a copy of the home page; the app shows the same page
// for addresses it reaches on its own.

export const NOT_FOUND_TITLE = 'Page not found | ProductRez'

/** prerender: the copy written into 404.html. It leaves the colour theme to the page's own script and skips the dialog. */
export default function NotFound({ prerender = false }: { prerender?: boolean }) {
  const [theme, toggleTheme] = useTheme()
  const mobile = useMedia('(max-width: 720px)')
  const { user } = useApp()
  const nav = useNavigate()
  const [authOpen, setAuthOpen] = useState(false)

  useLayoutEffect(() => { prerenderDone() }, [])
  useEffect(() => {
    document.title = NOT_FOUND_TITLE
    // Keep the address out of search results even when the app reached it without the server's 404.
    const had = document.querySelector<HTMLMetaElement>('meta[name=robots]')
    const robots = had ?? document.head.appendChild(Object.assign(document.createElement('meta'), { name: 'robots' }))
    const prev = robots.content
    robots.content = 'noindex'
    document.querySelector('link[rel=canonical]')?.remove()
    return () => { if (had) robots.content = prev; else robots.remove() }
  }, [])
  useEffect(() => {
    const prev = document.body.style.background
    document.body.style.background = theme === 'dark' ? '#0e0f12' : '#ffffff'
    return () => { document.body.style.background = prev }
  }, [theme])

  const signIn = () => { if (user) return nav('/score'); track('auth_opened', { source: 'not_found_nav' }); setAuthOpen(true) }

  return (
    <div className="lp" data-theme={prerender ? undefined : theme}>
      <a href="#main" className="sr-only">Skip to content</a>
      <MkNav theme={theme} toggleTheme={toggleTheme} onSignIn={signIn} />
      <main id="main">
        <section className="lp-sec lp-404">
          <div className="lp-wrap lp-feat">
            <div className="lp-feat-copy">
              <div className="name">Error 404</div>
              <h1>Page not found</h1>
              <p>The link may be old or mistyped. Check your resume for free, or pick up a free learning path.</p>
              <div className="lp-404-go">
                <Link to="/" className="lp-btn primary">Check my resume free</Link>
                <Link to="/ats-resume-checker" className="lp-btn quiet">ATS resume checker</Link>
              </div>
            </div>
            <div className="lp-lib">
              {PATHS.map((x) => <Link to={`/learn/${x.slug}`} key={x.id} className="lp-path"><span className="wk">{x.weeks} weeks</span><h2>{x.title}</h2><p>{x.blurb}</p></Link>)}
            </div>
          </div>
        </section>
      </main>
      <MkFoot theme={theme} toggleTheme={toggleTheme} />
      {!prerender && <div className={(mobile ? 'gm' : 'gd') + ' lp-layer'} data-theme={theme}>
        <GAuth theme={theme} open={authOpen} title="Sign in to ProductRez" onClose={() => setAuthOpen(false)} onDone={() => { setAuthOpen(false); nav('/score') }} />
      </div>}
    </div>
  )
}
