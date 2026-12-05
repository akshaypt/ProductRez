import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { GAuth, GScan, GToast } from '../g/shared'
import { COMPANIES, CURRENCIES, currencyLabel, LEVELS, TRACKS } from '../../lib/g/data'
import { useLanding, type Theme } from '../../lib/g/useLanding'
import { saveHandoffFromAnalysis } from '../../lib/g/handoff'
import { WhyPicks } from '../WhyPicks'
import { Logo } from '../Logo'
import { track, type Events } from '../../lib/analytics'
import { formatMoney, usePricing } from '../../lib/pricing'
import { useApp } from '../../state/app'
import { CONTACT_EMAIL } from '../../data/site'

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

const TEMPLATES = ['northstar', 'ledger', 'ink', 'launchpad', 'roadmap', 'signature', 'sprint']
const tName = (t: string) => t[0].toUpperCase() + t.slice(1)

/** Illustrative only: the page says so beside them. */
const SAMPLE_JOBS = [
  { role: 'Senior Product Manager, Payments', meta: 'Fintech scale-up · Bengaluru · ₹42L–₹54L', match: 91, ago: '9 hours ago' },
  { role: 'Product Manager, Platform & API', meta: 'B2B SaaS · Remote, US · $190k–$230k', match: 86, ago: '14 hours ago' },
  { role: 'Product Manager, AI Agents', meta: 'Series B startup · Hybrid, Pune', match: 82, ago: 'Yesterday' },
  { role: 'Group Product Manager, Growth', meta: 'Consumer app · Gurugram', match: 77, ago: 'Yesterday' },
]
const PATHS = [
  { weeks: 8, title: 'Break into PM in 8 weeks', blurb: 'For aspiring PMs and career switchers. Learn the job, build proof, then apply.' },
  { weeks: 2, title: 'PM interview crash course', blurb: 'Two weeks to a structured, confident interview performance.' },
  { weeks: 6, title: 'Become an AI PM in 6 weeks', blurb: 'Build the fluency to speak credibly about AI products and evals.' },
  { weeks: 6, title: 'From PM to Senior PM', blurb: 'For PMs with 2+ years who want scope, strategy and influence.' },
]
const FAQ = [
  ['What does the Resume Score check?', 'It reads your resume the way a PM hiring manager does: impact and metrics in each bullet, ownership, product craft, clarity and ATS readability. It is calibrated to the level, PM focus and company type you are aiming for, and it shows where your pay sits for that role in India or the US.'],
  ['Is it really free?', 'Your first Resume Score is free, and the PM Library is free for everyone without an account. Pro adds unlimited scores, the Resume Builder and Early Access Jobs.'],
  ['Where do Early Access Jobs come from?', 'Straight from the career pages and applicant tracking systems of product companies we track, not from job boards. New roles are picked up twice a day and closed ones are removed automatically.'],
  ['Will the resume pass applicant tracking systems?', 'Every template is single-column with real text, standard section headings and no tables or graphics, which is what applicant tracking systems parse reliably.'],
  ['What happens to my resume?', 'Your resume is read in your browser to produce the score. If you sign in, the result is saved to your account so you can come back to it. We never sell your data. The Privacy Policy has the details.'],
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

  const month = p ? formatMoney(p.prices.month, p.currency) : null
  const life = p ? formatMoney(p.launch.active ? p.prices.lifetime_launch : p.prices.lifetime, p.currency) : null
  const loadedLabel = L.reading ? 'Reading your resume…' : L.loaded ? L.loaded.name : 'Upload your resume'
  const loadedSub = L.reading ? 'It stays in your browser' : L.loaded ? `${L.loaded.pageCount ? `${L.loaded.pageCount} page${L.loaded.pageCount > 1 ? 's' : ''} · ` : ''}Ready to score` : 'PDF or DOCX, or drop the file here'

  return (
    <div className="lp" data-theme={theme}>
      <a href="#main" className="sr-only">Skip to content</a>
      <header className="lp-nav">
        <div className="lp-wrap lp-nav-in">
          <Link to="/" className="brand" aria-label="ProductRez home"><Logo size={28} /></Link>
          <nav className="lp-nav-links" aria-label="Primary">
            <a href="#score">Resume Score</a>
            <a href="#builder">Resume Builder</a>
            <a href="#jobs">Early Access Jobs</a>
            <a href="#library">PM Library</a>
            <a href="#pricing">Pricing</a>
          </nav>
          <div className="lp-nav-end">
            <button type="button" className="lp-icon-btn hide-sm" onClick={toggleTheme} aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}><I n={theme === 'dark' ? 'sun' : 'moon'} /></button>
            <button type="button" className="lp-btn quiet sm hide-sm" onClick={() => { cta('sign_in', 'nav'); openAuthTo('/score', 'nav') }}>Sign in</button>
            <a href="#top" className="lp-btn primary sm" onClick={toUpload('nav')}>Score my resume</a>
            <button type="button" className="lp-icon-btn lp-menu-btn" aria-expanded={sheet} aria-label="Menu" onClick={() => setSheet(!sheet)}><I n={sheet ? 'x' : 'menu'} /></button>
          </div>
        </div>
        <div className={'lp-sheet' + (sheet ? ' open' : '')}>
          {[['#score', 'Resume Score'], ['#builder', 'Resume Builder'], ['#jobs', 'Early Access Jobs'], ['#library', 'PM Library'], ['#pricing', 'Pricing']].map(([h, t]) => <a key={h} href={h} onClick={() => setSheet(false)}>{t}</a>)}
          <button type="button" className="lp-btn quiet" onClick={() => { setSheet(false); openAuthTo('/score', 'menu') }}>Sign in</button>
        </div>
      </header>

      <main id="main">
        <section className="lp-hero" id="top">
          <div className="lp-wrap lp-hero-grid">
            <div>
              <h1>Get the PM job your experience deserves.</h1>
              <p className="lede">ProductRez reads your resume the way PM hiring managers do, helps you rewrite every bullet until it proves impact, and finds PM roles straight from company career pages.</p>

              <div ref={box} className={'lp-upload' + (over ? ' over' : '')}
                onDragOver={(e) => { e.preventDefault(); setOver(true) }} onDragLeave={() => setOver(false)}
                onDrop={(e) => { e.preventDefault(); setOver(false); L.onFile(e.dataTransfer.files[0]) }}>
                <input ref={file} type="file" className="sr-only" aria-label="Upload your resume" accept=".pdf,.docx,.txt,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document" onChange={(e) => { L.onFile(e.target.files?.[0]); e.target.value = '' }} />
                <div className={'lp-drop' + (L.loaded ? ' loaded' : '')} role="button" tabIndex={0} onClick={() => file.current?.click()} onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), file.current?.click())}>
                  <span className="lp-drop-ico"><I n={L.loaded ? 'check' : 'upload'} s={18} /></span>
                  <span className="lp-drop-txt"><b>{loadedLabel}</b><span>{loadedSub}</span></span>
                  {!L.loaded && <span className="lp-btn quiet sm hide-sm" aria-hidden="true">Choose file</span>}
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
                <span><I n="check" s={14} />First score free</span>
                <span><I n="check" s={14} />No account needed to see it</span>
                <span><I n="check" s={14} />Pay bands for India and the US</span>
              </div>
              {L.loaded && <p className="lp-consent">Reviewing your resume means you agree to our <Link to="/terms">Terms</Link> and <Link to="/privacy">Privacy Policy</Link>.</p>}
            </div>

            <div className="lp-review" aria-label="Example: a resume reviewed by ProductRez" role="img">
              <div className="lp-paper">
                <div className="lp-sheetimg">
                  <img src="/templates/northstar.png" alt="" width={612} height={792} />
                  <span className="lp-mark" style={{ top: '32.6%', height: '5.1%' }} />
                  <span className="lp-mark good" style={{ top: '52.1%', height: '2.8%' }} />
                  <span className="lp-mark" style={{ top: '61.8%', height: '2.7%' }} />
                </div>
              </div>
              <div className="lp-notes">
                <div className="lp-note" style={{ top: '33%' }}><b>Show the outcome <em>+6</em></b>Activation went from 38% to 61%. Lead with that, then how.</div>
                <div className="lp-note good" style={{ top: '56%' }}><b>Strong bullet</b>Metric, method and timeframe are all here.</div>
                <div className="lp-note" style={{ top: '76%' }}><b>Prove the PRDs mattered <em>+4</em></b>What changed because of them?</div>
              </div>
              <div className="lp-scorecard">
                <div className="top"><span>Resume Score</span><span>Senior PM</span></div>
                <div className="num">78<small> / 100</small></div>
                <div className="sub">3 fixes found, worth up to +14</div>
              </div>
            </div>
          </div>
        </section>

        <section className="lp-proof" aria-label="ProductRez in numbers">
          <div className="lp-wrap lp-proof-in">
            <div><b>900+</b><span>product companies tracked</span></div>
            <div><b>Twice a day</b><span>new PM roles picked up</span></div>
            <div><b>7</b><span>ATS-safe resume templates</span></div>
            <div><b>60+</b><span>hand-picked PM resources</span></div>
          </div>
        </section>

        <section className="lp-sec" id="score">
          <div className="lp-wrap lp-feat">
            <div className="lp-feat-copy">
              <div className="name">Resume Score <span className="lp-tag">First score free</span></div>
              <h2>See your resume the way a hiring manager does.</h2>
              <p>Every bullet is checked for the things PM interviewers look for. You get a score for your target level and the exact lines to fix first.</p>
              <ul className="lp-list">
                <li><I n="check" />Impact, ownership, product craft and clarity, scored bullet by bullet</li>
                <li><I n="check" />Calibrated to your level, PM focus and the companies you want</li>
                <li><I n="check" />Where your pay sits against the market, in rupees or dollars</li>
              </ul>
              <a href="#top" className="lp-btn primary" onClick={toUpload('score')}>Score my resume</a>
            </div>
            <div className="lp-win">
              <div className="lp-win-bar"><b>Resume Score</b><span>Senior PM · B2B SaaS</span></div>
              <div className="lp-score">
                <div className="lp-score-side">
                  <div className="lp-ring">
                    <svg viewBox="0 0 120 120"><circle cx="60" cy="60" r="52" fill="none" stroke="var(--band)" strokeWidth="10" /><circle cx="60" cy="60" r="52" fill="none" stroke="var(--good)" strokeWidth="10" strokeLinecap="round" strokeDasharray="326.7" strokeDashoffset={326.7 * 0.16} /></svg>
                    <div className="t"><b>84</b><span>Interview ready</span></div>
                  </div>
                  <div className="lp-dims">
                    {[['Impact', 80], ['PM craft', 90], ['Ownership', 86], ['Clarity', 82]].map(([n, v]) => <div key={n} className="lp-dim"><span>{n}</span><i style={{ ['--w' as string]: `${v}%` }} /><b>{v}</b></div>)}
                  </div>
                </div>
                <div className="lp-score-main">
                  <div className="lp-bullet before">
                    <div className="lab"><span>Before</span><span>Impact 0 of 3</span></div>
                    <p>Automated customer support workflows using LLMs and collaborated with engineering to ship new dashboard features.</p>
                    <div className="chips"><span className="lp-chip warn">No metric</span><span className="lp-chip warn">No quality guardrail</span></div>
                  </div>
                  <div className="lp-bullet after">
                    <div className="lab"><span>After</span><span>Impact 3 of 3</span></div>
                    <p>Shipped an LLM support copilot across 3 regions, deflecting 31% of tier-1 tickets while holding CSAT at 4.6/5.</p>
                    <div className="chips"><span className="lp-chip ok">Before and after</span><span className="lp-chip ok">Guardrail</span><span className="lp-chip ok">Scope</span></div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section className="lp-sec lp-alt" id="builder">
          <div className="lp-wrap">
            <div className="lp-feat flip">
              <div className="lp-feat-copy">
                <div className="name">Resume Builder <span className="lp-tag pro">Pro</span></div>
                <h2>Rewrite every bullet until it proves impact.</h2>
                <p>The bullet coach asks what you owned, what moved and by how much, then suggests a rewrite. It never invents numbers you did not give it.</p>
                <ul className="lp-list">
                  <li><I n="check" />Seven single-column templates that applicant tracking systems read cleanly</li>
                  <li><I n="check" />Live score while you edit, so you can see each fix land</li>
                  <li><I n="check" />Clean PDF download, ready to send</li>
                </ul>
                <button type="button" className="lp-btn dark" onClick={() => { cta('writer', 'builder'); openAuthTo('/writer', 'builder') }}>Open the Resume Builder</button>
              </div>
              <div className="lp-win">
                <div className="lp-win-bar"><b>Resume Builder</b><span>Experience · Northwind Pay</span><span className="sp">Score 84</span></div>
                <div className="lp-build">
                  <div className="lp-build-edit">
                    <div className="lp-field">Role<div>Senior Product Manager</div></div>
                    <div className="lp-field">Bullet<div>Worked on the merchant onboarding roadmap and redesigned KYC.</div></div>
                    <div className="lp-coach">
                      <b>Bullet coach</b>
                      What changed for merchants? You mentioned activation in your notes: 38% to 61%.
                      <div className="lp-bullet after" style={{ marginTop: 10, background: 'var(--card)' }}><p>Owned the merchant onboarding roadmap across 3 squads; redesigned KYC after 40 customer interviews, lifting activation from 38% to 61% in two quarters.</p></div>
                      <div className="acts"><span className="lp-btn primary sm">Use this</span><span className="lp-btn quiet sm">Try another</span></div>
                    </div>
                  </div>
                  <div className="lp-build-prev"><img className="crop" src="/templates/northstar.png" alt="" width={612} height={792} loading="lazy" /></div>
                </div>
              </div>
            </div>
            <div className="lp-templates" aria-label="Resume templates">
              {TEMPLATES.map((t) => <figure key={t}><img src={`/templates/${t}.png`} alt={`${tName(t)} resume template`} width={612} height={792} loading="lazy" /><figcaption>{tName(t)}</figcaption></figure>)}
            </div>
          </div>
        </section>

        <section className="lp-sec" id="jobs">
          <div className="lp-wrap lp-feat">
            <div className="lp-feat-copy">
              <div className="name">Early Access Jobs <span className="lp-tag pro">Pro</span></div>
              <h2>PM roles from company career pages, ranked for you.</h2>
              <p>We watch the hiring pages of more than 900 product companies, so you see new PM roles soon after they are posted, often before they reach the big job boards.</p>
              <ul className="lp-list">
                <li><I n="check" />Only product management roles, from APM to Group PM</li>
                <li><I n="check" />Ranked by how well each one matches your resume</li>
                <li><I n="check" />Checked twice a day; closed roles disappear on their own</li>
              </ul>
              <button type="button" className="lp-btn dark" onClick={() => { cta('unlock_matches', 'jobs'); openAuthTo('/jobs', 'jobs') }}>See my matches</button>
            </div>
            <div className="lp-win">
              <div className="lp-win-bar"><b>Early Access Jobs</b><span>Ranked for your resume</span></div>
              {SAMPLE_JOBS.map((j) => (
                <div className="lp-jobs-row" key={j.role}>
                  <div><h4>{j.role}</h4><p>{j.meta}</p></div>
                  <div className="lp-match"><b>{j.match}% match</b><span>{j.ago}</span></div>
                </div>
              ))}
              <div className="lp-jobs-note">Example listings. Your matches come from your own resume after you sign in.</div>
            </div>
          </div>
        </section>

        <section className="lp-sec lp-alt" id="library">
          <div className="lp-wrap lp-feat flip">
            <div className="lp-feat-copy">
              <div className="name">PM Library <span className="lp-tag">Free</span></div>
              <h2>Learn the craft from people who do it well.</h2>
              <p>Videos, articles, books and podcasts we have picked for product managers, arranged into week-by-week learning paths. No account needed.</p>
              <div style={{ marginTop: 28 }}><Link to="/learn" className="lp-btn dark">Browse the PM Library</Link></div>
            </div>
            <div className="lp-lib">
              {PATHS.map((x) => <Link to="/learn" key={x.title} className="lp-path"><span className="wk">{x.weeks} weeks</span><h3>{x.title}</h3><p>{x.blurb}</p></Link>)}
            </div>
          </div>
        </section>

        <section className="lp-sec">
          <div className="lp-wrap">
            <div className="lp-head"><h2>From first upload to applying, in one place.</h2></div>
            <div className="lp-steps">
              <div className="lp-step"><h3>Score your resume</h3><p>Upload it and see your score, the bullets holding you back and where your pay sits.</p></div>
              <div className="lp-step"><h3>Fix it in the Resume Builder</h3><p>Rewrite each weak bullet with the coach and watch your score go up as you edit.</p></div>
              <div className="lp-step"><h3>Apply to roles that fit</h3><p>Pick from PM roles matched to your resume and apply on the company's own site.</p></div>
            </div>
          </div>
        </section>

        <section className="lp-sec lp-alt" id="pricing">
          <div className="lp-wrap">
            <div className="lp-head center"><h2>Start free. Upgrade when you start applying.</h2><p>One-time payments, no subscription that renews on its own.</p></div>
            <div className="lp-plans">
              <div className="lp-plan">
                <h3>Free</h3>
                <div className="lp-price"><b>{p ? formatMoney(0, p.currency) : '₹0'}</b></div>
                <ul className="lp-list">
                  <li><I n="check" />One Resume Score</li>
                  <li><I n="check" />The full PM Library and learning paths</li>
                  <li><I n="check" />Pay check for your level, in India or the US</li>
                </ul>
                <a href="#top" className="lp-btn quiet" onClick={toUpload('pricing_free')}>Score my resume</a>
              </div>
              <div className="lp-plan pro">
                <h3>Pro</h3>
                <div className="lp-price">{month ? <><b>{month}</b>for a month</> : <b>&nbsp;</b>}</div>
                <ul className="lp-list">
                  <li><I n="check" />Unlimited Resume Scores</li>
                  <li><I n="check" />Resume Builder with the bullet coach and all 7 templates</li>
                  <li><I n="check" />Early Access Jobs, ranked for your resume</li>
                  <li><I n="check" />Everything in Free</li>
                </ul>
                <Link to="/pricing" className="lp-btn primary" onClick={() => cta('pricing', 'pricing')}>See Pro plans</Link>
              </div>
            </div>
            {life && <p className="lp-plan-note">Or get lifetime access for {life}, paid once.{p?.refundDays ? ` Full refund within ${p.refundDays} days.` : ''}</p>}
          </div>
        </section>

        <section className="lp-sec" id="faq">
          <div className="lp-wrap">
            <div className="lp-head center"><h2>Questions people ask</h2></div>
            <div className="lp-faq">
              {FAQ.map(([q, a]) => <details key={q}><summary>{q}</summary><p>{a}</p></details>)}
            </div>
          </div>
        </section>

        <section className="lp-close">
          <div className="lp-wrap lp-close-in">
            <div><h2>Find out what your resume is really saying.</h2><p>It takes about 30 seconds, and your first score is free.</p></div>
            <a href="#top" className="lp-btn primary" onClick={toUpload('closing')}>Score my resume</a>
          </div>
        </section>
      </main>

      <footer className="lp-foot">
        <div className="lp-wrap">
          <div className="lp-foot-grid">
            <div><Logo size={26} /><p className="about">Resume and job search tools built only for product managers, for roles in India and the US.</p></div>
            <div><h4>Product</h4><ul><li><a href="#score">Resume Score</a></li><li><a href="#builder">Resume Builder</a></li><li><a href="#jobs">Early Access Jobs</a></li><li><Link to="/pricing">Pricing</Link></li></ul></div>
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
