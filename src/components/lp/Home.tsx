import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { Link } from 'react-router-dom'
import { GAuth, GScan, GToast } from '../g/shared'
import { useLanding, type Theme } from '../../lib/g/useLanding'
import { saveHandoffFromAnalysis } from '../../lib/g/handoff'
import { track, type Events } from '../../lib/analytics'
import { useVisitorCurrency } from '../../lib/geo'
import { prerenderDone } from '../../lib/prerender'
import { useApp } from '../../state/app'
import { Logo } from '../Logo'
import { I, MkFoot, MkNav } from './Chrome'
import { BookOpen, Buildings, ChartBar, FileText } from '@phosphor-icons/react'
import { BuilderDemo, DemoPlayer, JobsDemo, PayDemo, ScoreDemo, type Feature } from './Demos'
import { COMPARE, FAQ, FEATURES, PATHS } from './homeCopy'
import { UploadCard } from './UploadCard'

// The marketing home page. The product is the imagery: a real ProductRez template marked up the way the score reads it,
// then one section per feature, each showing that feature's own screen.
//
// The build also renders it into the static HTML (src/seo/static.tsx), so it shows before the app has loaded. That copy
// (`prerender`) leaves the colour theme to the page's own script and skips the dialogs.

export function Home({ theme, toggleTheme, mobile, prerender = false }: { theme: Theme; toggleTheme: () => void; mobile: boolean; prerender?: boolean }) {
  const L = useLanding()
  const { api } = useApp()
  const [authOpen, setAuthOpen] = useState(false)
  const [authNext, setAuthNext] = useState('/score')
  const box = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => { prerenderDone() }, [])

  const cta = (name: Events['landing_cta_clicked']['cta'], placement: string) => track('landing_cta_clicked', { cta: name, placement })
  const openAuthTo = (next: string, source: string) => { if (L.user) return L.go(next); saveHandoffFromAnalysis(); setAuthNext(next); setAuthOpen(true); track('auth_opened', { source: `landing_${source}` }) }
  const toUpload = (placement: string) => (e: React.MouseEvent) => {
    e.preventDefault(); cta('check_resume', placement)
    document.getElementById('top')?.scrollIntoView({ behavior: 'smooth' })
    setTimeout(() => { L.nudgeOnly(); if (!L.loaded) box.current?.querySelector<HTMLElement>('.lp-drop')?.focus({ preventScroll: true }) }, 300)
  }

  const money = useVisitorCurrency()
  // The static copy can't know the visitor's currency, so it carries both and the page's script shows one (scripts/prerender.ts).
  const cur = (usd: string, inr: string) => prerender ? <><span className="pr-usd">{usd}</span><span className="pr-inr">{inr}</span></> : money === 'USD' ? usd : inr
  const bar = (cls: string, usd: CSSProperties, inr: CSSProperties) => prerender
    ? <><b className={`${cls} pr-usd`} style={usd} /><b className={`${cls} pr-inr`} style={inr} /></>
    : <b className={cls} style={money === 'USD' ? usd : inr} />
  const features: Feature[] = useMemo(() => {
    const demo: Record<string, { length: number; render: Feature['render'] }> = {
      score: { length: 5200, render: (t) => <ScoreDemo t={t} /> },
      pay: { length: 5200, render: (t) => <PayDemo t={t} money={money} /> },
      builder: { length: 6800, render: (t) => <BuilderDemo t={t} /> },
      jobs: { length: 4400, render: (t) => <JobsDemo t={t} money={money} /> },
    }
    return FEATURES.map((f) => ({ id: f.id, name: f.name, ...(f.free ? { free: true } : {}), title: f.title, body: f.body, ...demo[f.id] }))
  }, [money])
  // Jump to a feature: switch the player to it, then bring the player itself (not the section heading) into the middle of the screen.
  const go = (id: string) => (e?: React.MouseEvent) => {
    e?.preventDefault()
    window.dispatchEvent(new CustomEvent('lp-demo', { detail: id }))
    requestAnimationFrame(() => {
      const narrow = window.matchMedia('(max-width: 1080px)').matches
      const el = document.querySelector<HTMLElement>(narrow ? '.dp-m' : '.dp')
      if (!el) return
      const nav = document.querySelector<HTMLElement>('.lp-nav')?.offsetHeight ?? 64
      const r = el.getBoundingClientRect()
      const room = window.innerHeight - nav
      const top = narrow || r.height > room ? r.top + window.scrollY - nav - 12 : r.top + window.scrollY - nav - (room - r.height) / 2
      window.scrollTo({ top: Math.max(0, top), behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
      history.replaceState(null, '', '#features')
    })
  }
  useEffect(() => {
    const m = /^#f-(score|pay|builder|jobs)$/.exec(window.location.hash)
    if (m) { const t = setTimeout(() => go(m[1])(), 350); return () => clearTimeout(t) }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="lp" data-theme={prerender ? undefined : theme}>
      <a href="#main" className="sr-only">Skip to content</a>
      <MkNav theme={theme} toggleTheme={toggleTheme} go={go} onSignIn={() => { cta('sign_in', 'nav'); openAuthTo('/score', 'nav') }} />

      <main id="main">
        <section className="lp-hero" id="top">
          <div className="lp-wrap lp-hero-grid">
            <div>
              <h1>Turn your resume into PM interviews.</h1>
              <p className="lede">See it the way PM hiring managers do, find out what your skills should pay, and apply to early PM roles before everyone else. Free, in 30 seconds.</p>

              <UploadCard L={L} box={box} />
            </div>

            <div className="lp-show" aria-label="Example results from ProductRez" role="img">
              <div className="lp-paper"><div className="lp-sheetimg"><picture>
                {/* phones don't show the page (lp.css hides .lp-paper up to 640px), so they get an empty image instead of downloading it */}
                <source media="(max-width: 640px)" srcSet="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7" />
                <source srcSet="/templates/northstar.webp" type="image/webp" />
                <img src="/templates/northstar.png" alt="Example product manager resume made with the ProductRez Resume Builder" width={612} height={792} fetchPriority="high" />
              </picture>
                <span className="lp-mark" style={{ top: '32.6%', height: '5.1%' }} />
                <span className="lp-mark good" style={{ top: '52.1%', height: '2.8%' }} />
              </div></div>
              <div className="lp-card c-score">
                <div className="k">Resume Score<span className="c-tag">Senior PM</span></div>
                <div className="c-score-body">
                  <div className="c-ring" style={{ '--p': 78 } as CSSProperties}><b>78</b><span>/100</span></div>
                  <div className="c-dims">
                    {([['Impact', 64], ['PM craft', 82], ['Ownership', 76], ['ATS ready', 94]] as const).map(([k, v]) => (
                      <div key={k}><span>{k}</span><i><b style={{ width: `${v}%` }} className={v < 70 ? 'lo' : ''} /></i></div>
                    ))}
                  </div>
                </div>
                <div className="c-score-foot"><span>3 fixes</span> lift you to <b>92</b></div>
              </div>
              <div className="lp-card c-pay">
                <div className="k">Salary check<span className="c-tag">Senior PM</span></div>
                <div className="c-pay-gap">
                  <span>You could be earning</span>
                  <div className="v green">{cur('+$45k', '+₹9L')}<small>more a year</small></div>
                </div>
                <div className="c-pay-bars">
                  <div className="pb"><span>You</span><i>{bar('you', { width: '67%' }, { width: '61%' })}</i><em>{cur('$245k', '₹35L')}</em></div>
                  <div className="pb"><span>Market</span><i>{bar('mkt', { left: '79%', width: '16%' }, { left: '77%', width: '16%' })}</i><em>{cur('$290–345k', '₹44–53L')}</em></div>
                </div>
              </div>
              <div className="lp-card c-job">
                <div className="k"><span className="dm-new">New</span>2 hours ago</div>
                <div className="t">Senior Product Manager, Payments</div>
                <div className="s muted">{cur('Fintech scale-up · New York', 'Fintech scale-up · Bengaluru')}</div>
                <div className="s green strong">91% match</div>
              </div>
            </div>
          </div>
        </section>

        <section className="lp-proof" aria-label="ProductRez in numbers">
          <div className="lp-wrap">
            <ul className="lp-proof-in">
              {([
                [Buildings, '900+', 'product companies', 'tracked for fresh PM roles'],
                [ChartBar, '4', 'PM levels', 'with pay bands, APM to Group PM'],
                [FileText, '7', 'resume templates', 'ATS-ready, made for PMs'],
                [BookOpen, '60+', 'free guides', 'in the PM Library'],
              ] as const).map(([Ico, n, what, more]) => (
                <li key={what}>
                  <span className="lp-proof-ico" aria-hidden="true"><Ico size={18} weight="duotone" /></span>
                  <b>{n}</b>
                  <span className="lp-proof-t"><strong>{what}</strong>{more}</span>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section className="lp-sec" id="features">
          <div className="lp-wrap">
            <div className="lp-head split"><h2>Everything you need to land your next PM role.</h2><p>From a rough resume to a PM offer.</p></div>
            <DemoPlayer features={features} onPick={(id) => track('landing_cta_clicked', { cta: 'demo', placement: id })} />
          </div>
        </section>

        <section className="lp-sec lp-alt" id="why">
          <div className="lp-wrap">
            <div className="lp-head"><h2>Made for product managers. Only product managers.</h2><p>General resume tools check spelling and keywords. ProductRez checks what PM hiring managers actually look for.</p></div>
            <div className="lp-compare" role="table" aria-label="ProductRez compared with general resume tools">
              <div className="row head" role="row"><span role="columnheader" /><span role="columnheader"><Logo size={22} /></span><span role="columnheader"><span className="long">General resume tools</span><span className="short">Other tools</span></span></div>
              {COMPARE.map(([k, a, b, sa, sb]) => (
                <div className="row" role="row" key={k}><span role="rowheader">{k}</span><span role="cell" className="us"><I n="check" s={16} /><span><span className="long">{a}</span><span className="short">{sa}</span></span></span><span role="cell" className="them"><I n="x" s={14} /><span><span className="long">{b}</span><span className="short">{sb}</span></span></span></div>
              ))}
            </div>
          </div>
        </section>

        <section className="lp-sec" id="library">
          <div className="lp-wrap lp-feat flip">
            <div className="lp-feat-copy">
              <div className="name">PM Library <span className="lp-tag">Free</span></div>
              <h2>Learn product management from the best, free.</h2>
              <p>Videos, articles, books and podcasts picked for PMs, arranged into week-by-week learning paths. No sign-up needed.</p>
              <div style={{ marginTop: 28 }}><Link to="/learn" className="lp-btn dark">Explore the PM Library</Link></div>
            </div>
            <div className="lp-lib">
              {PATHS.map((x) => <Link to={`/learn/${x.slug}`} key={x.id} className="lp-path"><span className="wk">{x.weeks} weeks</span><h3>{x.title}</h3><p>{x.blurb}</p></Link>)}
            </div>
          </div>
        </section>


        <section className="lp-sec lp-alt" id="faq">
          <div className="lp-wrap">
            <div className="lp-head center"><h2>Questions, answered</h2></div>
            <div className="lp-faq">
              {FAQ.map(([q, a]) => <details key={q}><summary>{q}</summary><p>{a}</p></details>)}
            </div>
          </div>
        </section>

        <section className="lp-close">
          <div className="lp-wrap lp-close-in">
            <div><h2>Find out what your skills are worth.</h2><p>Upload your resume and get your score and salary check in 30 seconds. Free.</p></div>
            <a href="#top" className="lp-btn primary" onClick={toUpload('closing')}>Check my resume</a>
          </div>
        </section>
      </main>

      <MkFoot theme={theme} toggleTheme={toggleTheme} go={go} />

      {/* the toast, scan and sign-in dialogs keep the look they have across the app */}
      {!prerender && <div className={(mobile ? 'gm' : 'gd') + ' lp-layer'} data-theme={theme}>
      <GToast msg={L.toast} />
      <GScan open={L.scan.open} plan={L.scan.plan} sub={`Calibrating to ${L.picks.level ?? 'your'} ${L.picks.track ?? 'PM'} roles...`} />
      <GAuth theme={theme} open={authOpen} title="Sign in to ProductRez" onClose={() => setAuthOpen(false)} onDone={() => { setAuthOpen(false); L.go(authNext) }} />
      </div>}
    </div>
  )
}
