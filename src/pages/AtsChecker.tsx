import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import '@fontsource-variable/inter'
import '../styles/gd.css'
import '../styles/gm.css'
import '../styles/g.css'
import '../styles/scan.css'
import '../styles/lp.css'
import { useLanding, useMedia, useTheme } from '../lib/g/useLanding'
import { useApp } from '../state/app'
import { hasStoredSession } from '../lib/util'
import { track } from '../lib/analytics'
import { prerenderDone } from '../lib/prerender'
import { GAuth, GScan, GToast } from '../components/g/shared'
import { I, MkFoot, MkNav } from '../components/lp/Chrome'
import { UploadCard } from '../components/lp/UploadCard'
import { ATS_CHECKS, ATS_FAQ, ATS_STEPS, ATS_TITLE } from '../components/lp/atsCopy'

// "Free ATS resume checker for product managers": its own page for the people who search for exactly that. It runs the same
// free check as the home page, explains what an applicant tracking system looks for, and answers the common questions.
// The build also renders it into the static HTML (src/seo/static.tsx), so it shows before the app has loaded.

const EXAMPLE: [string, boolean][] = [
  ['Text an ATS can read', true],
  ['Single-column layout', true],
  ['Standard section headings', true],
  ['Email, phone and LinkedIn found', true],
  ['Dates on every role', false],
  ['One date format', true],
  ['“Product Manager” spelled out', false],
  ['1 page, under 2.5 MB', true],
]

/** prerender: the copy written into the static HTML. It leaves the colour theme to the page's own script and skips the overlays. */
export default function AtsChecker({ prerender = false }: { prerender?: boolean }) {
  const [theme, toggleTheme] = useTheme()
  const mobile = useMedia('(max-width: 720px)')
  const { user, ready } = useApp()
  const go = useNavigate()
  const L = useLanding('ats_checker')
  const box = useRef<HTMLDivElement>(null)
  const [authOpen, setAuthOpen] = useState(false)

  useLayoutEffect(() => { prerenderDone() }, [])
  useEffect(() => { document.title = ATS_TITLE }, [])
  useEffect(() => {
    const prev = document.body.style.background
    document.body.style.background = theme === 'dark' ? '#0e0f12' : '#ffffff'
    return () => { document.body.style.background = prev }
  }, [theme])
  // Like the home page, this is for people who haven't signed in: someone signed in runs the same check in the app.
  useEffect(() => { if (ready && user) go('/score', { replace: true }) }, [ready, user, go])

  const toUpload = (placement: string) => (e: React.MouseEvent) => {
    e.preventDefault()
    track('landing_cta_clicked', { cta: 'check_resume', placement: `ats_${placement}` })
    document.getElementById('top')?.scrollIntoView({ behavior: 'smooth' })
    setTimeout(() => { L.nudgeOnly(); if (!L.loaded) box.current?.querySelector<HTMLElement>('.lp-drop')?.focus({ preventScroll: true }) }, 300)
  }
  const signIn = () => { track('landing_cta_clicked', { cta: 'sign_in', placement: 'ats_nav' }); track('auth_opened', { source: 'ats_nav' }); setAuthOpen(true) }

  // a saved session is still loading, or the person is signed in and on their way to the app: just the page background
  if (!prerender && (!ready ? hasStoredSession() : !!user)) return <div className="lp" data-theme={theme} />
  const passed = EXAMPLE.filter(([, ok]) => ok).length

  return (
    <div className="lp lpa" data-theme={prerender ? undefined : theme}>
      <a href="#main" className="sr-only">Skip to content</a>
      <MkNav theme={theme} toggleTheme={toggleTheme} onSignIn={signIn} />
      <main id="main">
        <section className="lp-hero" id="top">
          <div className="lp-wrap lp-hero-grid">
            <div>
              <h1>Free ATS resume checker for product managers</h1>
              <p className="lede">See how applicant tracking systems, and the PM hiring managers behind them, read your resume. Get the ATS check, a score for the level you’re aiming at and the lines to fix first, in 30 seconds.</p>
              <UploadCard L={L} box={box} />
            </div>
            <div className="lpa-demo" role="img" aria-label={`Example ATS check: ${passed} of ${EXAMPLE.length} checks passed`}>
              <div className="lpa-demo-head">
                <span className="lpa-demo-k">ATS check<span className="c-tag">Example</span></span>
                <b>{passed} of {EXAMPLE.length} passed</b>
              </div>
              <ul>
                {EXAMPLE.map(([k, ok]) => <li key={k} className={ok ? 'ok' : 'no'}><span className="lpa-mark"><I n={ok ? 'check' : 'x'} s={13} /></span>{k}</li>)}
              </ul>
              <div className="lpa-demo-foot"><span>2 fixes</span> before you apply</div>
            </div>
          </div>
        </section>

        <section className="lp-sec lp-alt" id="checks">
          <div className="lp-wrap">
            <div className="lp-head"><h2>What the ATS check looks at</h2><p>The things that make applicant tracking systems such as Workday, Greenhouse, Lever and Ashby misread a resume, each with the fix.</p></div>
            <ul className="lpa-checks">
              {ATS_CHECKS.map(([t, d]) => <li key={t}><span className="lpa-mark"><I n="check" s={14} /></span><div><h3>{t}</h3><p>{d}</p></div></li>)}
            </ul>
          </div>
        </section>

        <section className="lp-sec" id="beyond">
          <div className="lp-wrap">
            <div className="lp-head"><h2>Then the part only a PM tool checks</h2><p>Getting past the ATS only gets your resume read. ProductRez then reads it the way a PM hiring manager does.</p></div>
            <div className="lpa-get">
              <div><h3>ATS check</h3><p>Every parsing problem above that your resume has, with what to change.</p></div>
              <div><h3>PM resume score</h3><p>Each bullet read for outcomes, metrics, ownership and product judgement, scored for your target level and company type, with the lines to fix first.</p></div>
              <div><h3>Salary check</h3><p>What your skills should pay at your PM level, compared with what you earn now if you add it. Pay bands cover India and the US.</p></div>
            </div>
          </div>
        </section>

        <section className="lp-sec lp-alt" id="how">
          <div className="lp-wrap">
            <div className="lp-head"><h2>How it works</h2></div>
            <ol className="lpa-steps">
              {ATS_STEPS.map(([t, d], i) => <li key={t}><span className="lpa-n">{i + 1}</span><h3>{t}</h3><p>{d}</p></li>)}
            </ol>
            <p className="lpa-privacy"><I n="check" s={15} />Your resume is read and scored in your browser. The file itself is never uploaded. <Link to="/privacy" className="lp-link">What we keep</Link></p>
          </div>
        </section>

        <section className="lp-sec" id="faq">
          <div className="lp-wrap">
            <div className="lp-head center"><h2>ATS questions, answered</h2></div>
            <div className="lp-faq">
              {ATS_FAQ.map(([q, a]) => <details key={q}><summary>{q}</summary><p>{a}</p></details>)}
            </div>
          </div>
        </section>

        <section className="lp-close">
          <div className="lp-wrap lp-close-in">
            <div><h2>Check your resume before the ATS does.</h2><p>Upload it and get your ATS check, score and salary check in 30 seconds. Free.</p></div>
            <a href="#top" className="lp-btn primary" onClick={toUpload('closing')}>Check my resume</a>
          </div>
        </section>
      </main>
      <MkFoot theme={theme} toggleTheme={toggleTheme} />
      {!prerender && (
        <div className={(mobile ? 'gm' : 'gd') + ' lp-layer'} data-theme={theme}>
          <GToast msg={L.toast} />
          <GScan open={L.scan.open} plan={L.scan.plan} sub={`Calibrating to ${L.picks.level ?? 'your'} ${L.picks.track ?? 'PM'} roles...`} />
          <GAuth theme={theme} open={authOpen} title="Sign in to ProductRez" onClose={() => setAuthOpen(false)} onDone={() => setAuthOpen(false)} />
        </div>
      )}
    </div>
  )
}
