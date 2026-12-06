import { useVisitorCurrency } from '../../lib/geo'
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { Link } from 'react-router-dom'
import { Ico } from './icons'
import { track, type Events } from '../../lib/analytics'
import { GAuth, GScan, GToast } from './shared'
import { COMPANIES, CURR, CURRENCIES, currencyLabel, LEVELS, REWRITE_STEPS, SAMPLE_JOBS, TRACKS } from '../../lib/g/data'
import { useLanding, type Theme } from '../../lib/g/useLanding'
import { analysisStore } from '../../lib/g/store'
import { ConsentNote } from '../ConsentNote'
import { Logo } from '../Logo'
import { WhyPicks } from '../WhyPicks'
import { saveHandoffFromAnalysis } from '../../lib/g/handoff'
import { ReportView } from './ReportView'

const ARC = 314

export function LandingDesktop({ theme, toggleTheme, view }: { theme: Theme; toggleTheme: () => void; view: 'landing' | 'report' }) {
  const analysis = useSyncExternalStore(analysisStore.subscribe, analysisStore.get)
  const L = useLanding()
  const [authOpen, setAuthOpen] = useState(false)
  const [menu, setMenu] = useState<string | null>(null)
  const [expanded, setExpanded] = useState(false)
  const [fixes, setFixes] = useState<number[]>([])
  const [cur, setCur] = useState<'INR' | 'USD'>(useVisitorCurrency())
  const dz = useRef<HTMLDivElement>(null)
  const file = useRef<HTMLInputElement>(null)
  const [over, setOver] = useState(false)

  useEffect(() => { const c = () => setMenu(null); document.addEventListener('click', c); return () => document.removeEventListener('click', c) }, [])
  useEffect(() => {
    if (!L.nudge || !dz.current) return
    dz.current.classList.remove('nudge'); void dz.current.offsetWidth; dz.current.classList.add('nudge')
  }, [L.nudge])

  const score = Math.min(100, 85 + fixes.reduce((a, b) => a + b, 0))
  const C = CURR[cur]
  const toDrop = (e: React.MouseEvent) => { e.preventDefault(); cta('check_resume', 'nav'); document.getElementById('drop')?.scrollIntoView({ behavior: 'smooth' }); setTimeout(L.nudgeOnly, 250) }
  const [authNext, setAuthNext] = useState('/score')
  const openAuthTo = (next: string, source = 'nav') => { if (L.user) return L.go(next); saveHandoffFromAnalysis(); setAuthNext(next); setAuthOpen(true); track('auth_opened', { source: `landing_${source}` }) }
  const openAuthFromNav = (source = 'nav') => openAuthTo('/score', source)
  const cta = (name: Events['landing_cta_clicked']['cta'], placement: string) => track('landing_cta_clicked', { cta: name, placement })

  const pill = (id: 'level' | 'track' | 'company' | 'currency', placeholder: string, opts: { label: string }[]) => {
    const val = id === 'currency' ? currencyLabel(L.picks.currency) : L.picks[id]
    return (
      <span className="inline-pick">
        <button type="button" className={'pick-btn' + (val ? '' : ' empty')} aria-haspopup="listbox" aria-expanded={menu === id} onClick={(e) => { e.stopPropagation(); setMenu(menu === id ? null : id) }}>
          <span className="pick-label">{val ?? placeholder}</span><Ico n="down" sm />
        </button>
        <div className={'pick-menu' + (menu === id ? ' g-open' : '')} role="listbox">
          {opts.map((o) => (
            <button type="button" role="option" aria-selected={val === o.label} className="pick-opt" key={o.label} onClick={(e) => { e.stopPropagation(); id === 'currency' ? L.setCurrency(CURRENCIES.find((c) => c.label === o.label)!.v) : L.setPicks({ ...L.picks, [id]: o.label }); setMenu(null) }}>{o.label}</button>
          ))}
        </div>
      </span>
    )
  }

  const stageTitle = L.reading ? 'Reading your resume…' : L.loaded ? `${L.loaded.name} loaded` : 'Drop your resume onto the scanner'
  const stageSub = L.reading ? 'Reading it in your browser.' : L.loaded ? `${L.loaded.pageCount ? L.loaded.pageCount + ' page' + (L.loaded.pageCount > 1 ? 's' : '') + ' detected. ' : ''}Hit “Review My Resume” below.` : 'Click to upload or drag a file here. We spot weak bullets and pay gaps in 30s.'

  return (
    <>
      <nav className="nav">
        <div className="container nav-inner">
          <Link to="/" className="brand" aria-label="ProductRez home"><Logo size={30} /></Link>
          <div className="nav-links">
            <a href="#preview">How It Works</a>
            <a href="#jobs">Early Access Jobs</a>
            <a href="#rewriter">The Writer</a>
          </div>
          <div className="nav-cta">
            <button className="g-btn btn-ghost" onClick={toggleTheme} aria-label="Toggle theme" title={theme === 'dark' ? 'Switch to light' : 'Switch to dark'} style={{ padding: '8px 10px' }}><Ico n={theme === 'dark' ? 'sun' : 'moon'} /></button>
            {!L.user && <button type="button" className="g-btn btn-ghost" onClick={() => { cta('sign_in', 'nav'); openAuthFromNav('nav') }}>Sign in</button>}
            <a href="#drop" className="g-btn btn-primary" onClick={toDrop}>Check My Resume</a>
          </div>
        </div>
      </nav>

      {view === 'report' && analysis ? (
        <ReportView v="d" a={analysis} signedIn={!!L.user} onSignIn={() => { saveHandoffFromAnalysis(); setAuthOpen(true) }} onBack={() => L.go('/')} go={L.go} />
      ) : (
      <>
      <main id="main">
      <section className="g-hero" id="drop">
        <div className="container hero-grid">
          <div>
            <div className="g-eyebrow"><span className="g-dot" /> Made Exclusively for Product Managers</div>
            <h1>Stop Getting Ghosted.<br /><span>Know What Hiring Managers Actually See.</span></h1>
            <p className="hero-sub">Get an honest 30-second teardown of your resume, market standing, and salary fit.</p>
            <div className="hero-proof">
              <span><Ico n="check" sm /> Free instant check · No signup</span>
              <span><Ico n="check" sm /> Calibrated to your level &amp; target companies</span>
              <span><Ico n="check" sm /> Actionable fixes, not generic fluff</span>
            </div>
          </div>

          <div className="drop-card">
            <div
              ref={dz}
              className={'drop-stage' + (over ? ' dragover' : '') + (L.reading ? ' reading' : '')}
              role="button" tabIndex={0} aria-label="Upload your resume"
              onClick={() => file.current?.click()}
              onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), file.current?.click())}
              onDragOver={(e) => { e.preventDefault(); setOver(true) }}
              onDragLeave={() => setOver(false)}
              onDrop={(e) => { e.preventDefault(); setOver(false); L.onFile(e.dataTransfer.files[0]) }}
            >
              <input ref={file} type="file" style={{ display: "none" }} accept=".pdf,.docx,.txt,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document" onChange={(e) => { L.onFile(e.target.files?.[0]); e.target.value = '' }} />
              <div className="stage-grid">
                <div className="doc-float">
                  <div className="doc-name" /><div className="doc-role" /><div className="doc-b" /><div className="doc-b g-warn" /><div className="doc-b w80" /><div className="doc-b g-ok" /><div className="doc-b w65" /><div className="doc-b" />
                  <span className="pin-tag pin-1">No metric</span><span className="pin-tag pin-2">+14% delta</span>
                </div>
                <div className="stage-copy">
                  <div className="mini-kicker"><Ico n="sparkle" sm /> Instant PM Teardown</div>
                  <h3>{stageTitle}</h3>
                  <p>{stageSub}</p>
                  <div className="file-formats"><span>PDF</span><span>DOCX</span></div>
                </div>
              </div>
            </div>
            {L.fileError && <p className="drop-err" role="alert">{L.fileError}</p>}

            <div className="madlibs">
              <div style={{ fontSize: 11.5, color: L.autofilled ? 'var(--emerald)' : 'var(--muted)', marginBottom: 4, lineHeight: 1.4 }}>
                {L.autofilled ? 'Pre-filled from your resume. Click any pill to adjust:' : 'Auto-fills from your resume after upload, or pick manually:'}
              </div>
              I'm targeting {pill('level', 'Select level', LEVELS)} roles in {pill('track', 'PM focus', TRACKS)} at {pill('company', 'company type', COMPANIES)}, paid in {pill('currency', 'pick currency', CURRENCIES)}.
              <WhyPicks why={L.why} auto={L.auto} picks={L.picks} />
            </div>

            <div className={'jd-box' + (L.jdOpen ? ' g-open' : '')}>
              <textarea aria-label="Target job description" placeholder="Paste the job description here to see which exact skills you're missing..." value={L.jd} onChange={(e) => L.setJd(e.target.value)} />
            </div>

            <div className="cta-row">
              <button type="button" className="g-btn btn-primary" onClick={L.review}>Review My Resume <Ico n="arrow" /></button>
              <button type="button" className="jd-pill" onClick={() => L.setJdOpen(!L.jdOpen)} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><Ico n={L.jdOpen ? 'minus' : 'plus'} sm /> {L.jdOpen ? 'Hide JD' : 'Target JD'}</button>
            </div>
            <ConsentNote />
          </div>
        </div>
      </section>

      <section className="g-band" id="preview">
        <div className="container">
          <div className="section-head">
            <div className="kicker">What You Get in 30 Seconds</div>
            <h2>Your Entire PM Profile, Decoded in One View</h2>
            <p>Tap the suggested fixes below to watch the score climb, and switch the pay view between rupees and dollars. This is a sample; your report uses your own resume.</p>
          </div>
          <div className="bento-shell">
            <div className={'bento-collapse' + (expanded ? ' expanded' : '')}>
              <div className="bento-grid">
                <div className="bento-card bento-score">
                  <div className="b-head"><div className="b-title"><span className="b-icon"><Ico n="bars" sm /></span>PM Resume Score</div><span className="b-badge">Interactive</span></div>
                  <div className="gauge-wrap">
                    <div className="gauge-svg">
                      <svg viewBox="0 0 120 120"><circle className="gauge-bg" cx="60" cy="60" r="50" /><circle className="gauge-fg" cx="60" cy="60" r="50" style={{ strokeDashoffset: ARC - (ARC * score) / 100, stroke: score >= 90 ? 'var(--emerald)' : 'var(--accent)' }} /></svg>
                      <div className="gauge-center"><span className="gauge-val">{score}</span><span className="gauge-sub">{score >= 90 ? <>Interview<br />Ready</> : 'Strong'}</span></div>
                    </div>
                    <div className="mini-dims">
                      {[['Impact', 92], ['PM Craft', 96], ['Ownership', 91], ['Readability', 96], ['Experience', 85], ['Clarity', 88]].map(([n, v]) => (
                        <div className="mini-dim" key={n}><div className="mini-dim-top"><span>{n}</span><strong>{v}</strong></div><div className="bar-track"><div className="bar-fill" style={{ width: `${v}%` }} /></div></div>
                      ))}
                    </div>
                  </div>
                  <div className="fix-sim">
                    <span className="fix-sim-label">Click to simulate fixes:</span>
                    {[[5, 'Trim 6-bullet role (+5)'], [2, 'Vary "designed" opener (+2)']].map(([pts, t]) => (
                      <button type="button" key={t as string} aria-pressed={fixes.includes(pts as number)} className={'fix-chip' + (fixes.includes(pts as number) ? ' applied' : '')} onClick={() => setFixes((f) => (f.includes(pts as number) ? f.filter((x) => x !== pts) : [...f, pts as number]))}><Ico n="check" sm />{t}</button>
                    ))}
                  </div>
                </div>

                <div className="bento-card bento-xray">
                  <div className="b-head"><div className="b-title"><span className="b-icon"><Ico n="search" sm /></span>Line-by-Line Bullet X-Ray</div><span className="b-badge">Spots Missing Guardrails</span></div>
                  <div className="diff-stack">
                    <div className="diff-box before">
                      <div className="diff-label"><span style={{ color: 'var(--rose)' }}>Before: Sounds Like a Task List</span><span className="g-tag t-bad">Impact 0/3</span></div>
                      <p>"Automated customer support workflows using LLMs and collaborated with engineering to ship new dashboard features."</p>
                      <div className="pill-row"><span className="g-tag t-bad">No Metric</span><span className="g-tag t-warn">Missing CSAT Guardrail</span></div>
                    </div>
                    <div className="diff-box after">
                      <div className="diff-label"><span style={{ color: 'var(--emerald)' }}>After: Outcome + Quality Guardrail</span><span className="g-tag t-ok">Impact 3/3</span></div>
                      <p>"Shipped RAG support copilot across 3 regions, deflecting 31% of tier-1 tickets while holding CSAT flat at 4.6/5 via a 300-case eval set."</p>
                      <div className="pill-row"><span className="g-tag t-ok">Before/After Delta</span><span className="g-tag t-ok">Guardrail Proven</span><span className="g-tag t-ok">AI Evals</span></div>
                    </div>
                  </div>
                </div>

                <div className="bento-card bento-market">
                  <div className="b-head"><div className="b-title"><span className="b-icon"><Ico n="globe" sm /></span>Market Standing &amp; Career Story</div><span className="b-badge">Top 12%</span></div>
                  <div className="pct-bar-wrap">
                    <div className="pct-top"><div><span className="pct-big">88th</span> <span style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--muted)' }}>percentile among Senior PMs</span></div><span style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--emerald)' }}>Interview Ready</span></div>
                    <div className="pct-track"><div className="pct-marker" /></div>
                  </div>
                  <div className="track-grid">
                    {[['94%', 'Core PM'], ['80%', 'Growth'], ['71%', 'B2B SaaS'], ['61%', 'AI / ML']].map(([v, n]) => <div className="track-pill" key={n}><strong>{v}</strong><span>{n}</span></div>)}
                  </div>
                  <div className="story-split">
                    <div className="story-box"><h4 style={{ color: 'var(--emerald)' }}>+ Career Strength</h4>Founder to Product Leader arc signals high ownership &amp; 78% metric density.</div>
                    <div className="story-box"><h4 style={{ color: 'var(--amber)' }}>! Narrative Risk</h4>Older roles show 90% metrics vs. 63% in your latest role. Lead with recent wins.</div>
                  </div>
                </div>

                <div className="bento-card bento-comp">
                  <div className="b-head">
                    <div className="b-title"><span className="b-icon"><Ico n="dollar" sm /></span>Salary &amp; Expectation Check</div>
                    <div className="curr-switch">
                      {(['INR', 'USD'] as const).map((k) => <button type="button" key={k} className={'curr-btn' + (cur === k ? ' g-active' : '')} aria-pressed={cur === k} onClick={() => setCur(k)}>{k === 'INR' ? 'INR (L)' : 'USD ($k)'}</button>)}
                    </div>
                  </div>
                  <div className="g-band-vis">
                    <div className="band-labels"><span>{C.min}</span><span style={{ color: 'var(--ink)' }}>{C.mid}</span><span>{C.max}</span></div>
                    <div className="band-rail"><div className="band-sweet" /><div className="sal-pin cur" style={{ left: C.pinC }} title="Sample Current" /><div className="sal-pin g-exp" style={{ left: C.pinE }} title="Sample Expected" /></div>
                    <div className="pill-row" style={{ marginTop: 12 }}><span className="g-tag t-warn">{C.cur}</span><span className="g-tag t-ok">{C.exp}</span></div>
                    <p style={{ fontSize: 12.5, color: 'var(--ink-2)', marginTop: 10 }}>{C.note}</p>
                  </div>
                  <div className="fix-sim">
                    <span className="fix-sim-label">Unlocked after your free resume check.</span>
                    <a href="#drop" onClick={toDrop} style={{ fontSize: 12, fontWeight: 700, color: 'var(--accent)', textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: 4 }}>Check your own numbers <Ico n="arrow" sm /></a>
                  </div>
                </div>
              </div>
            </div>
            <div className="bento-fade">
              <button type="button" className="bento-toggle" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}><span>{expanded ? 'Collapse Preview' : 'Expand Full 30s Preview'}</span><Ico n={expanded ? 'up' : 'down'} sm /></button>
            </div>
          </div>
        </div>
      </section>

      <section className="jobs-band" id="jobs">
        <div className="container">
          <div className="jobs-top">
            <div><h2>Early Access PM Jobs.</h2><p>Roles from company career pages, matched to your resume and pay band. Updated twice a day, and old listings are removed automatically.</p></div>
            <button type="button" className="jobs-cta" onClick={() => { cta('unlock_matches', 'jobs'); openAuthFromNav('jobs') }} style={{ border: 'none', cursor: 'pointer' }}>Unlock Your Matches <Ico n="arrow" sm /></button>
          </div>
          <div className="ticket-grid">
            {SAMPLE_JOBS.map((j) => (
              <a key={j.role} href="/jobs" className="g-ticket" onClick={(e) => { e.preventDefault(); cta('job_ticket', 'jobs'); openAuthFromNav('job_ticket') }}>
                <div className="ticket-top"><span>{j.co}</span><span className="ticket-time">{j.ago}</span></div>
                <div><h3>{j.role}</h3><div className="ticket-loc">{j.loc}</div></div>
                <div className="ticket-foot"><span className="ticket-match">{j.match}% Match</span><Ico n="arrow" sm /></div>
              </a>
            ))}
          </div>
          <p className="sample-note" style={{ color: 'rgba(9,9,11,.7)' }}>Sample listings shown. Your real matches appear after you sign in.</p>
        </div>
      </section>

      <section className="g-band" id="rewriter">
        <div className="container">
          <div className="section-head">
            <div className="kicker">The Writer</div>
            <h2>Fix it line by line. Watch the score climb.</h2>
            <p>Pick a template, apply the coach’s suggestions, and download a clean PDF. It takes minutes, not days.</p>
          </div>
          <div className="rw-shell">
            <div className="rw-steps" style={{ gridTemplateColumns: 'repeat(3, 1fr)' }}>
              {REWRITE_STEPS.map((s, i) => (
                <div className="rw-step" key={s.t}>
                  <div className="rw-step-top"><span className="rw-ico"><Ico n={s.ico} /></span><span className="rw-num">STEP 0{i + 1}</span></div>
                  <h3>{s.t}</h3><p>{s.d}</p>
                </div>
              ))}
            </div>
            <div style={{ textAlign: 'center', marginTop: 24 }}>
              {L.user
                ? <Link to="/writer" className="g-btn btn-primary">Open the Writer <Ico n="arrow" /></Link>
                : <button type="button" className="g-btn btn-primary" onClick={() => { cta('writer', 'writer'); openAuthTo('/writer', 'writer') }}>Start free, then open the Writer <Ico n="arrow" /></button>}
              <p className="rw-note">Your first resume score is free. The Writer is part of ProductRez Pro, a one-time payment with no subscription.</p>
            </div>
          </div>
        </div>
      </section>
      </main>

      <footer>
        <div className="container footer-inner">
          <span>ProductRez · Built exclusively for Product Managers</span>
          <div className="footer-links">
            <Link to="/methodology">How scoring works</Link>
            <a href="mailto:contact@productrez.com">Contact</a>
            <Link to="/privacy">Privacy</Link>
            <Link to="/terms">Terms</Link>
          </div>
        </div>
      </footer>
      </>
      )}

      <GToast msg={L.toast} />
      <GScan open={L.scan.open} plan={L.scan.plan} sub={`Calibrating to ${L.picks.level ?? 'your'} ${L.picks.track ?? 'PM'} roles...`} />
      <GAuth theme={theme} open={authOpen} title={view === 'report' ? 'Sign in to unlock your full report' : 'Sign in to ProductRez'} onClose={() => setAuthOpen(false)} onDone={() => { setAuthOpen(false); if (view !== 'report') L.go(authNext) }} />
    </>
  )
}
