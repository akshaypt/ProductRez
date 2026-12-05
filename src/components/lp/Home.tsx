import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { Link } from 'react-router-dom'
import { GAuth, GScan, GToast } from '../g/shared'
import { COMPANIES, CURRENCIES, currencyLabel, LEVELS, TRACKS } from '../../lib/g/data'
import { useLanding, type Theme } from '../../lib/g/useLanding'
import { saveHandoffFromAnalysis } from '../../lib/g/handoff'
import { WhyPicks } from '../WhyPicks'
import { Logo } from '../Logo'
import { track, type Events } from '../../lib/analytics'
import { formatMoney, priceOf, sixMonthSaving, usePricing } from '../../lib/pricing'
import { useApp } from '../../state/app'
import { CONTACT_EMAIL } from '../../data/site'
import { BuilderDemo, DemoPlayer, JobsDemo, PayDemo, ScoreDemo, type Feature } from './Demos'

// The marketing home page. The product is the imagery: a real ProductRez template marked up the way the score reads it,
// then one section per feature, each showing that feature's own screen.

const P: Record<string, string> = {
  check: 'M20 6 9 17l-5-5',
  upload: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12',
  file: 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6',
  down: 'M6 9l6 6 6-6',
  moon: 'M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z',
  sun: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32 1.41 1.41M2 12h2m16 0h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41',
  menu: 'M4 7h16M4 12h16M4 17h16',
  x: 'M18 6 6 18M6 6l12 12',
}
const I = ({ n, s = 16 }: { n: keyof typeof P; s?: number }) => (
  <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={P[n]} /></svg>
)

const PATHS = [
  { weeks: 8, title: 'Break into PM in 8 weeks', blurb: 'For aspiring PMs and career switchers. Learn the job, build proof, then apply.' },
  { weeks: 2, title: 'PM interview crash course', blurb: 'Two weeks to a structured, confident interview performance.' },
  { weeks: 6, title: 'Become an AI PM in 6 weeks', blurb: 'Build the fluency to speak credibly about AI products and evals.' },
  { weeks: 6, title: 'From PM to Senior PM', blurb: 'For PMs with 2+ years who want scope, strategy and influence.' },
]
const FAQ = [
  ['What does ProductRez check in my resume?', 'Each bullet is read the way a PM hiring manager reads it: is there an outcome, a metric, a timeframe, real ownership and product judgement? You get a score for the level you are aiming at and a ranked list of the lines that will lift it most.'],
  ['How does the salary check work?', 'Tell us the level, PM focus and company type you are aiming for, and your current pay if you like. We place it against market pay for similar PM roles (salary bands currently cover India and the US) and show where your resume says you should sit. It is a guide for your next conversation, not an offer.'],
  ['Is it free?', 'Your first resume check, salary check included, is free and needs no sign-up. The PM Library is free for everyone. Pro adds unlimited checks, the Resume Builder and Early Access Jobs.'],
  ['Where do Early Access Jobs come from?', 'Straight from the career pages of more than 900 product companies. You only see roles posted in the last 3 days, and closed ones disappear on their own, so you apply while the list of applicants is still short.'],
  ['Will my resume get through applicant tracking systems?', 'Every template is single-column with real text, standard headings and no tables or graphics, which is what applicant tracking systems read reliably.'],
] as const
const COMPARE = [
  ['What gets checked', 'Outcomes, metrics, experiments and ownership in every bullet', 'Spelling, keywords and length', 'Impact, metrics and ownership', 'Spelling and keywords'],
  ['Pay', 'Your pay against the market for your PM level and city', 'Not covered', 'Your pay vs the PM market', 'Not covered'],
  ['Jobs', 'Only PM roles, straight from company career pages', 'Every kind of role, from job boards', 'PM roles from company sites', 'Every role, from job boards'],
  ['Rewrites', 'Built around impact, using only numbers you give it', 'Generic wording that can invent claims', 'Only your real numbers', 'Can invent claims'],
] as const


export function Home({ theme, toggleTheme, mobile }: { theme: Theme; toggleTheme: () => void; mobile: boolean }) {
  const L = useLanding()
  const { api } = useApp()
  const p = usePricing(api)
  const [authOpen, setAuthOpen] = useState(false)
  const [authNext, setAuthNext] = useState('/score')
  const [menu, setMenu] = useState<string | null>(null)
  const [sheet, setSheet] = useState(false)
  const [over, setOver] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const file = useRef<HTMLInputElement>(null)

  useEffect(() => { const c = () => setMenu(null); document.addEventListener('click', c); return () => document.removeEventListener('click', c) }, [])
  useEffect(() => {
    if (!L.nudge || !box.current) return
    box.current.classList.remove('nudge'); void box.current.offsetWidth; box.current.classList.add('nudge')
  }, [L.nudge])

  const cta = (name: Events['landing_cta_clicked']['cta'], placement: string) => track('landing_cta_clicked', { cta: name, placement })
  const openAuthTo = (next: string, source: string) => { if (L.user) return L.go(next); saveHandoffFromAnalysis(); setAuthNext(next); setAuthOpen(true); track('auth_opened', { source: `landing_${source}` }) }
  const toUpload = (placement: string) => (e: React.MouseEvent) => {
    e.preventDefault(); setSheet(false); cta('check_resume', placement)
    document.getElementById('top')?.scrollIntoView({ behavior: 'smooth' })
    setTimeout(() => { L.nudgeOnly(); if (!L.loaded) file.current?.focus() }, 300)
  }

  const pick = (id: 'level' | 'track' | 'company' | 'currency', placeholder: string, opts: { label: string }[]) => {
    const val = id === 'currency' ? currencyLabel(L.picks.currency) : L.picks[id]
    return (
      <span className="lp-pick">
        <button type="button" className={val ? '' : 'empty'} aria-haspopup="listbox" aria-expanded={menu === id} onClick={(e) => { e.stopPropagation(); setMenu(menu === id ? null : id) }}>
          {val ?? placeholder}<I n="down" s={13} />
        </button>
        <span className={'lp-pick-menu' + (menu === id ? ' open' : '')} role="listbox">
          {opts.map((o) => (
            <button type="button" role="option" aria-selected={val === o.label} key={o.label} onClick={(e) => { e.stopPropagation(); id === 'currency' ? L.setCurrency(CURRENCIES.find((c) => c.label === o.label)!.v) : L.setPicks({ ...L.picks, [id]: o.label }); setMenu(null) }}>{o.label}</button>
          ))}
        </span>
      </span>
    )
  }

  const money = p?.currency === 'USD' ? 'USD' : 'INR'
  const features: Feature[] = useMemo(() => [
    { id: 'score', name: 'Resume Score', free: true, title: 'See what hiring managers see.', body: 'Every bullet is checked for impact, ownership and product sense. You get a score for your target level and the exact lines to fix first.', length: 5200, render: (t) => <ScoreDemo t={t} /> },
    { id: 'pay', name: 'Salary Check', free: true, title: 'Find out if you’re underpaid.', body: 'Compare your pay with the market for your PM level, focus and city, and see what your resume says you could earn.', length: 5200, render: (t) => <PayDemo t={t} money={money} /> },
    { id: 'builder', name: 'Resume Builder', title: 'Turn tasks into results.', body: 'The bullet coach turns weak lines into measurable impact, using only the numbers you give it. Pick from 7 ATS-ready templates and download a PDF.', length: 6800, render: (t) => <BuilderDemo t={t} /> },
    { id: 'jobs', name: 'Early Access Jobs', title: 'Apply before the crowd.', body: 'Fresh PM roles straight from the career pages of 900+ product companies, ranked by how well they match your resume.', length: 4400, render: (t) => <JobsDemo t={t} money={money} /> },
  ], [money])
  const go = (id: string) => { setSheet(false); window.dispatchEvent(new CustomEvent('lp-demo', { detail: id })) }
  const loadedLabel = L.reading ? 'Reading your resume…' : L.loaded ? L.loaded.name : (mobile ? 'Get your free score' : 'Drop your resume here')
  const loadedSub = L.reading ? 'It stays in your browser' : L.loaded ? `${L.loaded.pageCount ? `${L.loaded.pageCount} page${L.loaded.pageCount > 1 ? 's' : ''} · ` : ''}Ready to score` : 'PDF or DOCX · Results in 30s'

  return (
    <div className="lp" data-theme={theme}>
      <a href="#main" className="sr-only">Skip to content</a>
      <header className="lp-nav">
        <div className="lp-wrap lp-nav-in">
          <Link to="/" className="brand" aria-label="ProductRez home"><Logo size={28} /></Link>
          <nav className="lp-nav-links" aria-label="Primary">
            <a href="#features" onClick={() => go('score')}>Resume Score</a>
            <a href="#features" onClick={() => go('pay')}>Salary Check</a>
            <a href="#features" onClick={() => go('builder')}>Resume Builder</a>
            <a href="#features" onClick={() => go('jobs')}>Jobs</a>
            <a href="#library">PM Library</a>
            <a href="#pricing">Pricing</a>
          </nav>
          <div className="lp-nav-end">
            <button type="button" className="lp-icon-btn hide-sm" onClick={toggleTheme} aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}><I n={theme === 'dark' ? 'sun' : 'moon'} /></button>
            <button type="button" className="lp-btn quiet sm hide-sm" onClick={() => { cta('sign_in', 'nav'); openAuthTo('/score', 'nav') }}>Sign in</button>
            <a href="#top" className="lp-btn primary sm" onClick={toUpload('nav')}>Check my resume</a>
            <button type="button" className="lp-icon-btn lp-menu-btn" aria-expanded={sheet} aria-label="Menu" onClick={() => setSheet(!sheet)}><I n={sheet ? 'x' : 'menu'} /></button>
          </div>
        </div>
        <div className={'lp-sheet' + (sheet ? ' open' : '')}>
          {[['#features', 'Features'], ['#library', 'PM Library'], ['#pricing', 'Pricing'], ['#faq', 'Questions']].map(([h, t]) => <a key={h} href={h} onClick={() => setSheet(false)}>{t}</a>)}
          <button type="button" className="lp-btn quiet" onClick={() => { setSheet(false); openAuthTo('/score', 'menu') }}>Sign in</button>
        </div>
      </header>

      <main id="main">
        <section className="lp-hero" id="top">
          <div className="lp-wrap lp-hero-grid">
            <div>
              <h1>Land a better PM role. Get paid what you’re worth.</h1>
              <p className="lede">See your resume the way hiring managers do, find out where your pay really stands, and apply to fresh PM roles before everyone else.</p>

              <div ref={box} className={'lp-upload' + (over ? ' over' : '')}
                onDragOver={(e) => { e.preventDefault(); setOver(true) }} onDragLeave={() => setOver(false)}
                onDrop={(e) => { e.preventDefault(); setOver(false); L.onFile(e.dataTransfer.files[0]) }}>
                <input ref={file} type="file" className="sr-only" aria-label="Upload your resume" accept=".pdf,.docx,.txt,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document" onChange={(e) => { L.onFile(e.target.files?.[0]); e.target.value = '' }} />
                <div className={'lp-drop' + (L.loaded ? ' loaded' : '')} role="button" tabIndex={0} onClick={() => file.current?.click()} onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), file.current?.click())}>
                  <span className="lp-drop-ico"><I n={L.loaded ? 'check' : 'upload'} s={18} /></span>
                  <span className="lp-drop-txt"><b>{loadedLabel}</b><span>{loadedSub}</span></span>
                  {!L.loaded && <span className="lp-btn primary lp-drop-btn" aria-hidden="true"><I n="upload" s={16} />Upload resume</span>}
                  {L.loaded && <span className="lp-btn quiet sm hide-sm" aria-hidden="true">Replace</span>}
                </div>
                {L.fileError && <p className="lp-err" role="alert">{L.fileError}</p>}
                {L.loaded && (
                  <>
                    <div className="lp-calib">
                      <div className={'lp-hint' + (L.autofilled ? ' ok' : '')}>{L.autofilled ? 'Filled in from your resume. Change anything that is off.' : 'Tell us what you are aiming for.'}</div>
                      I'm targeting {pick('level', 'level', LEVELS)} roles in {pick('track', 'PM focus', TRACKS)} at {pick('company', 'company type', COMPANIES)}, paid in {pick('currency', 'currency', CURRENCIES)}.
                      <WhyPicks why={L.why} auto={L.auto} picks={L.picks} />
                    </div>
                    {L.jdOpen && <div className="lp-jd"><textarea aria-label="Job description" placeholder="Paste a job description to see which skills it asks for that your resume does not show." value={L.jd} onChange={(e) => L.setJd(e.target.value)} /></div>}
                    <div className="lp-upload-foot">
                      <button type="button" className="lp-btn primary" onClick={L.review}>Review my resume</button>
                      <button type="button" className="lp-btn quiet" onClick={() => L.setJdOpen(!L.jdOpen)}>{L.jdOpen ? 'Remove job description' : 'Add a job description'}</button>
                    </div>
                  </>
                )}
              </div>
              <div className="lp-fine">
                <span><I n="check" s={14} />Free</span>
                <span><I n="check" s={14} />No sign-up</span>
                <span><I n="check" s={14} />Built for product managers</span>
              </div>
              {L.loaded && <p className="lp-consent">Reviewing your resume means you agree to our <Link to="/terms">Terms</Link> and <Link to="/privacy">Privacy Policy</Link>.</p>}
            </div>

            <div className="lp-show" aria-label="Example results from ProductRez" role="img">
              <div className="lp-paper"><div className="lp-sheetimg"><img src="/templates/northstar.png" alt="" width={612} height={792} />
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
                  <div className="v green">{money === 'USD' ? '+$45k' : '+₹9L'}<small>more a year</small></div>
                </div>
                <div className="c-pay-bars">
                  <div className="pb"><span>You</span><i><b className="you" style={{ width: money === 'USD' ? '67%' : '61%' }} /></i><em>{money === 'USD' ? '$245k' : '₹35L'}</em></div>
                  <div className="pb"><span>Market</span><i><b className="mkt" style={money === 'USD' ? { left: '79%', width: '16%' } : { left: '77%', width: '16%' }} /></i><em>{money === 'USD' ? '$290–345k' : '₹44–53L'}</em></div>
                </div>
              </div>
              <div className="lp-card c-job">
                <div className="k"><span className="dm-new">New</span>2 hours ago</div>
                <div className="t">Senior Product Manager, Payments</div>
                <div className="s muted">{money === 'USD' ? 'Fintech scale-up · New York' : 'Fintech scale-up · Bengaluru'}</div>
                <div className="s green strong">91% match</div>
              </div>
            </div>
          </div>
        </section>

        <section className="lp-proof" aria-label="ProductRez in numbers">
          <div className="lp-wrap lp-proof-in">
            <div><b>900+</b><span>product companies watched for new PM roles</span></div>
            <div><b>Every level</b><span>PM salary bands from APM to Group PM</span></div>
            <div><b>7</b><span>ATS-ready templates designed for PMs</span></div>
            <div><b>60+</b><span>free resources in the PM Library</span></div>
          </div>
        </section>

        <section className="lp-sec" id="features">
          <div className="lp-wrap">
            <div className="lp-head"><h2>Everything you need to land your next PM role.</h2><p>From the first read of your resume to the moment you apply.</p></div>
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
              {PATHS.map((x) => <Link to="/learn" key={x.title} className="lp-path"><span className="wk">{x.weeks} weeks</span><h3>{x.title}</h3><p>{x.blurb}</p></Link>)}
            </div>
          </div>
        </section>

        <section className="lp-sec lp-alt" id="pricing">
          <div className="lp-wrap">
            <div className="lp-head center"><h2>Start free. Go Pro when you start applying.</h2><p>Pay once. Nothing renews on its own.</p></div>
            <div className="lp-plans">
              <div className="lp-plan">
                <h3>Free</h3>
                <div className="lp-price"><b>{p ? formatMoney(0, p.currency) : '\u00a0'}</b></div>
                <p className="lp-plan-cap">Resume Score, salary check and the full PM Library. No card needed.</p>
                <a href="#top" className="lp-btn quiet" onClick={toUpload('pricing_free')}>Start free</a>
              </div>
              {([
                ['month', '1 month', null, '30 days of Pro'],
                ['six_months', '6 months', p ? `Save ${sixMonthSaving(p)}%` : null, '182 days of Pro'],
                ['lifetime', 'Lifetime', p?.launch.active ? 'Launch price' : 'Best value', 'Pay once, keep Pro forever'],
              ] as const).map(([id, name, chip, cap]) => (
                <div key={id} className={'lp-plan' + (id === 'lifetime' ? ' pro' : '')}>
                  <h3>{name}{chip && <span className={'lp-chip' + (id === 'lifetime' ? ' hot' : '')}>{chip}</span>}</h3>
                  <div className="lp-price">
                    <b>{p ? formatMoney(priceOf(p, id), p.currency) : '\u00a0'}</b>
                    {id === 'lifetime' && p?.launch.active && <s>{formatMoney(p.prices.lifetime, p.currency)}</s>}
                  </div>
                  <p className="lp-plan-cap">{id === 'lifetime' && p?.launch.active ? `Launch price for the first ${p.launch.seats} members` : cap}</p>
                  <Link to="/pricing" className={'lp-btn ' + (id === 'lifetime' ? 'primary' : 'quiet')} onClick={() => cta('pricing', 'pricing')}>Choose</Link>
                </div>
              ))}
            </div>
            <div className="lp-pro-incl">
              <b>Every Pro plan includes</b>
              <span><I n="check" />Unlimited resume and salary checks</span>
              <span><I n="check" />Resume Builder and 7 templates</span>
              <span><I n="check" />Early Access Jobs, ranked for your resume</span>
            </div>
            {p?.refundDays ? <p className="lp-plan-note">Full refund within {p.refundDays} days on any plan.</p> : null}
          </div>
        </section>

        <section className="lp-sec" id="faq">
          <div className="lp-wrap">
            <div className="lp-head center"><h2>Questions, answered</h2></div>
            <div className="lp-faq">
              {FAQ.map(([q, a]) => <details key={q}><summary>{q}</summary><p>{a}</p></details>)}
            </div>
          </div>
        </section>

        <section className="lp-close">
          <div className="lp-wrap lp-close-in">
            <div><h2>Find out what you’re worth.</h2><p>Upload your resume and get your score and salary check in 30 seconds. Free.</p></div>
            <a href="#top" className="lp-btn primary" onClick={toUpload('closing')}>Check my resume</a>
          </div>
        </section>
      </main>

      <footer className="lp-foot">
        <div className="lp-wrap">
          <div className="lp-foot-grid">
            <div><Logo size={26} /><p className="about">Resume, salary and job tools built only for product managers.</p></div>
            <div><h4>Product</h4><ul><li><a href="#features">Resume Score</a></li><li><a href="#features">Salary Check</a></li><li><a href="#features">Resume Builder</a></li><li><a href="#features">Early Access Jobs</a></li><li><Link to="/pricing">Pricing</Link></li></ul></div>
            <div><h4>Learn</h4><ul><li><Link to="/learn">PM Library</Link></li><li><Link to="/methodology">How scoring works</Link></li></ul></div>
            <div><h4>Company</h4><ul><li><a href={`mailto:${CONTACT_EMAIL}`}>Contact</a></li><li><Link to="/privacy">Privacy</Link></li><li><Link to="/terms">Terms</Link></li></ul></div>
          </div>
          <div className="lp-foot-base">© {new Date().getFullYear()} ProductRez</div>
        </div>
      </footer>

      {/* the toast, scan and sign-in dialogs keep the look they have across the app */}
      <div className={(mobile ? 'gm' : 'gd') + ' lp-layer'} data-theme={theme}>
      <GToast msg={L.toast} />
      <GScan open={L.scan.open} plan={L.scan.plan} sub={`Calibrating to ${L.picks.level ?? 'your'} ${L.picks.track ?? 'PM'} roles...`} />
      <GAuth open={authOpen} title="Sign in to ProductRez" onClose={() => setAuthOpen(false)} onDone={() => { setAuthOpen(false); L.go(authNext) }} />
      </div>
    </div>
  )
}
