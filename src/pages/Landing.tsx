import { useEffect, useSyncExternalStore } from 'react'
import { currencyForMarket } from '../lib/util'
import { useNavigate } from 'react-router-dom'
import '@fontsource-variable/inter'
import '../styles/gd.css'
import '../styles/gm.css'
import '../styles/g.css'
import '../styles/scan.css'
import { LandingDesktop } from '../components/g/LandingDesktop'
import { LandingMobile } from '../components/g/LandingMobile'
import { useMedia, useTheme } from '../lib/g/useLanding'
import { analysisStore } from '../lib/g/store'
import { useApp } from '../state/app'
import type { Analysis } from '../lib/g/analyze'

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
  useEffect(() => {
    document.title = view === 'report' ? 'Your PM resume report | ProductRez' : 'ProductRez | Built Exclusively for Product Managers'
    // links like /#jobs from the legal pages land on that section; everything else starts at the top
    const id = view === 'landing' ? window.location.hash.slice(1) : ''
    const el = id ? document.getElementById(id) : null
    if (el) setTimeout(() => el.scrollIntoView({ block: 'start' }), 50)
    else window.scrollTo(0, 0)
  }, [view])
  useEffect(() => {
    // The marketing pages own the whole viewport colour, so keep the browser chrome and overscroll in sync.
    const prev = document.body.style.background
    document.body.style.background = theme === 'dark' ? '#09090b' : '#fafaf9'
    return () => { document.body.style.background = prev }
  }, [theme])
  const cls = (mobile ? 'gm' : 'gd') + (view === 'report' ? ' is-report' : '')
  return (
    <div className={cls} data-theme={theme}>
      {mobile ? <LandingMobile theme={theme} toggleTheme={toggle} view={view} /> : <LandingDesktop theme={theme} toggleTheme={toggle} view={view} />}
    </div>
  )
}

export default function Landing() { return <Page view="landing" /> }
export function Report() { return <Page view="report" /> }
