import { lazy, Suspense, useEffect, useRef, useSyncExternalStore } from 'react'
import { currencyForMarket, hasStoredSession } from '../lib/util'
import { useNavigate } from 'react-router-dom'
import '@fontsource-variable/inter'
import '../styles/gd.css'
import '../styles/gm.css'
import '../styles/g.css'
import '../styles/scan.css'
import '../styles/lp.css'
import { Home } from '../components/lp/Home'
import { HOME_TITLE } from '../components/lp/homeCopy'
import { prerenderShowing } from '../lib/prerender'
import { loadReportDesktop, loadReportMobile } from '../components/g/reportScreens'
import { useMedia, useTheme } from '../lib/g/useLanding'
import { analysisStore } from '../lib/g/store'
import { useApp } from '../state/app'
import type { Analysis } from '../lib/g/analyze'

// Only needed once a check is done, so not part of the first download (see reportScreens.ts).
const LandingDesktop = lazy(() => loadReportDesktop().then((m) => ({ default: m.LandingDesktop })))
const LandingMobile = lazy(() => loadReportMobile().then((m) => ({ default: m.LandingMobile })))

function Page({ view }: { view: 'landing' | 'report' }) {
  const [theme, toggle] = useTheme()
  const mobile = useMedia('(max-width: 720px)')
  const analysis = useSyncExternalStore(analysisStore.subscribe, analysisStore.get)
  const go = useNavigate()
  const { api, user, ready } = useApp()
  // A fresh report only exists in memory. After a refresh, a signed-in person gets their saved check back; anyone else starts over.
  useEffect(() => {
    if (view !== 'report' || analysis || !ready) return
    if (!user || !api) return void go('/', { replace: true })
    api.getLatestScan().then((s) => {
      if (!s) return go('/', { replace: true })
      const a: Analysis = { resume: { name: s.fileName, text: '', pageCount: null, size: 0, source: 'pdf' }, picks: { ...s.picks, currency: s.picks.currency ?? currencyForMarket(s.report.contextUsed.market) }, jd: '', report: s.report }
      analysisStore.set(a)
    }).catch(() => go('/', { replace: true }))
  }, [view, analysis, ready, user, api, go])
  // Taking over from the home page's prerendered copy (lib/prerender.ts): the visitor may have scrolled already, so stay put.
  const replacing = useRef(prerenderShowing())
  useEffect(() => {
    document.title = view === 'report' ? 'Your PM resume report | ProductRez' : HOME_TITLE
    if (replacing.current) { replacing.current = false; return }
    // links like /#jobs from the legal pages land on that section; everything else starts at the top
    const id = view === 'landing' ? window.location.hash.slice(1) : ''
    const el = id ? document.getElementById(id) : null
    if (el) setTimeout(() => el.scrollIntoView({ block: 'start' }), 50)
    else window.scrollTo(0, 0)
  }, [view])
  useEffect(() => {
    // The marketing pages own the whole viewport colour, so keep the browser chrome and overscroll in sync.
    const prev = document.body.style.background
    document.body.style.background = theme === 'dark' ? (view === 'landing' ? '#0e0f12' : '#09090b') : (view === 'landing' ? '#ffffff' : '#fafaf9')
    return () => { document.body.style.background = prev }
  }, [theme])
  // The marketing page is for people who haven't signed in. Someone who arrives already signed in (a bookmark, the logo
  // on Terms, a typed URL) goes straight to the app. Checked once, when the session is known, so signing in from this
  // page still lands wherever the sign-in was headed (e.g. the Writer).
  const checked = useRef(false)
  useEffect(() => {
    if (view !== 'landing' || !ready || checked.current) return
    checked.current = true
    if (user) go('/score', { replace: true })
  }, [view, ready, user, go])
  const cls = (mobile ? 'gm' : 'gd') + (view === 'report' ? ' is-report' : '')
  // a saved session is still loading: show the page background, not a flash of the signed-out page
  if (view === 'landing' && (!ready ? hasStoredSession() : !!user && !checked.current) ) return <div className={cls} data-theme={theme} style={{ minHeight: '100vh' }} />
  // A report with nothing in memory is being fetched or sent home: keep the page background until one of those happens.
  if (view === 'report' && !analysis) return <div className={cls} data-theme={theme} style={{ minHeight: '100vh' }} />
  if (view === 'landing') return <Home theme={theme} toggleTheme={toggle} mobile={mobile} />
  return (
    <div className={cls} data-theme={theme}>
      <Suspense fallback={<div style={{ minHeight: '100vh' }} />}>
        {mobile ? <LandingMobile theme={theme} toggleTheme={toggle} view={view} /> : <LandingDesktop theme={theme} toggleTheme={toggle} view={view} />}
      </Suspense>
    </div>
  )
}

export default function Landing() { return <Page view="landing" /> }
export function Report() { return <Page view="report" /> }
