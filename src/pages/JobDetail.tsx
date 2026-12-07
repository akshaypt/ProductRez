import { useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import { skillLabel } from '@ats'
import { useApp } from '../state/app'
import type { Job } from '../lib/types'
import { Icon } from '../components/Icon'
import { AuthPrompt, LockCard } from '../components/Paywall'
import { FitMeter, LEVELS, Logo, MODES, Posting, ago, feedOf, fitBand, money } from '../components/jobs/parts'
import { loadJobs } from '../lib/jobsStore'
import { useViewed } from '../lib/viewedJobs'
import '../styles/jobs.css'
import { track, trackOnce } from '../lib/analytics'
import { PageLoader } from '../components/Loader'
import { applySite } from '../components/jobs/logo'

export default function JobDetail() {
  const { id = '' } = useParams()
  const nav = useNavigate()
  const came = (useLocation().state ?? {}) as { from?: string; position?: number }
  const { user, ent, api, openAuth, ready, toast } = useApp()
  const { mark } = useViewed(user?.id)
  const [job, setJob] = useState<Job | null | undefined>(undefined) // undefined: loading, null: not found
  const [text, setText] = useState<string | null | undefined>(undefined)
  const [error, setError] = useState(false)

  useEffect(() => {
    if (!api || !user || !ent.active) return
    let live = true
    setJob(undefined); setText(undefined); setError(false)
    loadJobs(api, user.id).then((l) => { if (live) setJob(l.find((j) => j.id === id) ?? null) }).catch(() => { if (live) setError(true) })
    api.jobDescription(id).then((t) => { if (live) setText(t) }).catch(() => { if (live) setText(null) })
    return () => { live = false }
  }, [api, user?.id, ent.active, id])

  useEffect(() => { if (job) trackOnce(`job:${job.id}`, 'job_opened', { job_id: job.id, company: job.company, level: job.level ?? null, match: job.match?.score ?? null, position: came.position ?? null, source: came.from ?? 'direct' }) }, [job])
  const apply = (j: Job, source: string) => { mark(j.id); track('job_apply_clicked', { job_id: j.id, company: j.company, level: j.level ?? null, match: j.match?.score ?? null, source }) }
  useEffect(() => { if (job) document.title = `${job.title}, ${job.company} | ProductRez` }, [job])

  // After the header scrolls away, a slim bar keeps the title, fit and Apply in view.
  const head = useRef<HTMLElement>(null)
  const [stuck, setStuck] = useState(false)
  useEffect(() => {
    const el = head.current
    if (!el || typeof IntersectionObserver === 'undefined') return
    const io = new IntersectionObserver(([e]) => setStuck(!e.isIntersecting && e.boundingClientRect.top < 0), { threshold: 0 })
    io.observe(el)
    return () => io.disconnect()
  }, [job])
  const copy = async () => {
    try { await navigator.clipboard.writeText(window.location.href); toast('Link copied') } catch { toast('Could not copy the link', 'err') }
  }

  const back = () => (window.history.length > 1 ? nav(-1) : nav('/jobs'))
  const backBtn = <button type="button" className="jd-back" onClick={back}><Icon name="arrow" size={14} style={{ transform: 'rotate(180deg)' }} /> All jobs</button>

  if (!ready) return <div className="page"><PageLoader /></div>
  if (!user) return <div className="page">{backBtn}<AuthPrompt title="Sign in to see this role" body="Sign in and we show how well it fits your resume." onSignIn={() => openAuth('Sign in to see this role.')} /></div>
  if (!ent.active) return <div className="page">{backBtn}<LockCard feature="job" /></div>
  if (error) return <div className="page">{backBtn}<div className="card" style={{ textAlign: 'center', padding: '2rem' }}><p className="muted">Could not load this role. Please try again.</p></div></div>
  if (job === undefined) return <div className="page">{backBtn}<div className="skeleton" style={{ height: 360 }} /></div>
  if (job === null)
    return (
      <div className="page">{backBtn}
        <div className="card stack" style={{ textAlign: 'center', justifyItems: 'center', padding: '2.2rem 1.2rem' }}>
          <h3>This role is no longer listed</h3>
          <p className="muted">Roles come off the list 72 hours after they are posted, or sooner when the company closes them.</p>
          <Link className="btn sm" to="/jobs">See current roles</Link>
        </div>
      </div>
    )

  const m = job.match
  const total = m ? m.matched.length + m.missing.length : 0
  const band = m ? fitBand(m.score) : null
  const feed = feedOf(job)
  const a = ago(job)
  const pay = money(job)
  const site = feed ? null : applySite(job.url) // a job site or form rather than the employer
  const applyLabel = feed ? `Apply on ${feed.name}` : site ? `Apply on ${site}` : `Apply on ${job.company}'s site`
  const foundOn = feed ? ` · via ${feed.name}` : job.id.startsWith('linkedin:') ? ' · found on LinkedIn' : " · from the company's own job board"
  const missing = m ? m.missing.slice(0, 3).map(skillLabel) : []
  return (
    <div className="page jd">
      <div className={`jd-stick ${stuck ? 'on' : ''}`} aria-hidden={!stuck}>
        <div className="jd-stick-in">
          <Logo job={job} size={32} />
          <b>{job.title} <span>· {job.company}</span></b>
          {m && band && <span className={`jd-stick-fit ${band.tone}`}>{m.score}% {band.word}</span>}
          <a className="btn dark sm" href={job.url} target="_blank" rel="noopener noreferrer" tabIndex={stuck ? 0 : -1} onClick={() => apply(job, 'detail_sticky')}>Apply <Icon name="external" size={13} /></a>
        </div>
      </div>
      {backBtn}
      <header className="jd-head" ref={head}>
        <div className="jd-who">
          <div className="jd-co">
            <Logo job={job} size={56} />
            <div>
              <strong>{job.company}</strong>
              <small><span className={a.fresh ? 'jd-new' : ''}>{a.fresh ? 'New · ' : ''}Posted {a.label.toLowerCase()}</span>{foundOn}</small>
            </div>
          </div>
          <h1>{job.title}</h1>
          <dl className="jd-facts">
            <div><dt><Icon name="pin" size={13} /> Location</dt><dd>{job.location || (job.country === 'IN' ? 'India' : job.country === 'US' ? 'United States' : 'Anywhere')}</dd></div>
            <div><dt><Icon name="home" size={13} /> Work mode</dt><dd>{job.workMode ? MODES[job.workMode] : <span className="muted">Not stated</span>}</dd></div>
            <div><dt><Icon name="score" size={13} /> Level</dt><dd>{job.level ? LEVELS[job.level] : 'Not stated'}{job.yearsRequired ? ` · ${job.yearsRequired}+ yrs` : ''}</dd></div>
            <div><dt>Pay</dt><dd>{pay ?? <span className="muted">Not listed</span>}</dd></div>
          </dl>
        </div>
        <aside className="jd-act" aria-label="Your fit and apply">
          {m && band ? (
            <>
              <div className={`jd-fit ${band.tone}`}><span className="n">{m.score}<small>%</small></span><span className="w">{band.word}</span></div>
              <FitMeter score={m.score} wide />
              {total > 0 && <p>Your resume covers {m.matched.length} of {total} skills this role lists.{missing.length ? ` Missing: ${missing.join(', ')}${m.missing.length > 3 ? ` and ${m.missing.length - 3} more` : ''}.` : ''}</p>}
              <a className="jd-more" href="#jd-match" onClick={(e) => { e.preventDefault(); document.getElementById('jd-match')?.scrollIntoView({ behavior: 'smooth', block: 'start' }) }}>See what matches</a>
            </>
          ) : (
            <p>Score your resume to see how well you fit this role. <Link to="/score">Score my resume</Link></p>
          )}
          <a className="btn dark jd-apply" href={job.url} target="_blank" rel="noopener noreferrer" onClick={() => apply(job, 'detail')}>{applyLabel} <Icon name="external" size={14} /></a>
          <div className="jd-act-sub"><span>Opens in a new tab</span><button type="button" onClick={copy}><Icon name="copy" size={13} /> Copy link</button></div>
        </aside>
      </header>

      <div className="jd-grid">
        <section className="jd-desc" aria-label="Job description">
          <h2>About the role</h2>
          {text === undefined ? <div className="skeleton" style={{ height: 220 }} />
            : text ? <Posting text={text} />
            : <p className="muted">No description was published. Use Apply to read it on the company site.</p>}
          {feedOf(job) && <p className="faint" style={{ fontSize: '0.82rem', marginTop: 14 }}>{feedOf(job)!.short ? "This is a short summary. The full posting is on the employer's page: use Apply. " : ''}Job data from <a href={feedOf(job)!.url} target="_blank" rel="noopener noreferrer">{feedOf(job)!.name}</a>.</p>}
        </section>

        <aside className="jd-side" aria-label="How you match" id="jd-match">
          {m ? (
            <div className="card jd-match">
              <h3>How you match</h3>
              {m.matched.length > 0 && <><h4>You have</h4><div className="jc-skills">{m.matched.map((k) => <span key={k} className="sk have"><Icon name="check" size={11} /> {skillLabel(k)}</span>)}</div></>}
              {m.missing.length > 0 && <><h4>Not on your resume</h4><div className="jc-skills">{m.missing.map((k) => <span key={k} className="sk lack">{skillLabel(k)}</span>)}</div><p className="faint" style={{ fontSize: '0.82rem' }}>Add these only where they are true. The <Link to="/writer">Resume Builder</Link> can help you place them.</p></>}
            </div>
          ) : null}
        </aside>
      </div>

      <div className="jd-bar">
        {m && band && <span className={`jd-bar-fit ${band.tone}`}><b>{m.score}%</b> {band.word}</span>}
        <a className="btn dark" href={job.url} target="_blank" rel="noopener noreferrer" onClick={() => apply(job, 'detail_bar')}>{feed || site ? applyLabel : 'Apply on company site'} <Icon name="external" size={14} /></a>
      </div>
    </div>
  )
}
