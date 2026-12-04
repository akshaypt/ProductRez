import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import { skillLabel } from '@ats'
import { useApp } from '../state/app'
import type { Job } from '../lib/types'
import { Icon } from '../components/Icon'
import { AuthPrompt, LockCard } from '../components/Paywall'
import { Facts, Logo, Posting, Score, feedOf } from '../components/jobs/parts'
import { loadJobs } from '../lib/jobsStore'
import { useViewed } from '../lib/viewedJobs'
import '../styles/jobs.css'
import { track, trackOnce } from '../lib/analytics'

export default function JobDetail() {
  const { id = '' } = useParams()
  const nav = useNavigate()
  const came = (useLocation().state ?? {}) as { from?: string; position?: number }
  const { user, ent, api, openAuth, ready } = useApp()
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

  const back = () => (window.history.length > 1 ? nav(-1) : nav('/jobs'))
  const backBtn = <button type="button" className="jd-back" onClick={back}><Icon name="arrow" size={14} style={{ transform: 'rotate(180deg)' }} /> All jobs</button>

  if (!ready) return <div className="page"><div className="skeleton" style={{ height: 320 }} /></div>
  if (!user) return <div className="page">{backBtn}<AuthPrompt title="Sign in to see this role" body="Sign in and we show how well it fits your resume." onSignIn={() => openAuth('Sign in to see this role.')} /></div>
  if (!ent.active) return <div className="page">{backBtn}<LockCard title="Unlock Early Access Jobs" body="See every early access PM role with the full description, your match and the apply link." /></div>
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
  return (
    <div className="page jd">
      {backBtn}
      <header className="jd-head">
        <Logo company={job.company} big />
        <div className="jd-title">
          <h1>{job.title}</h1>
          <div className="jc-sub">{job.company}<span aria-hidden="true"> · </span><span style={{ display: 'inline-block' }}><Icon name="pin" size={12} /> {job.location || job.country}</span></div>
          <Facts job={job} />
        </div>
        <a className="btn dark jd-apply" href={job.url} target="_blank" rel="noopener noreferrer" onClick={() => apply(job, 'detail')}>Apply <Icon name="external" size={14} /></a>
      </header>

      <div className="jd-grid">
        <section className="jd-desc" aria-label="Job description">
          <h2>About the role</h2>
          {text === undefined ? <div className="skeleton" style={{ height: 220 }} />
            : text ? <Posting text={text} />
            : <p className="muted">No description was published. Use Apply to read it on the company site.</p>}
          {feedOf(job) && <p className="faint" style={{ fontSize: '0.82rem', marginTop: 14 }}>{feedOf(job)!.short ? "This is a short summary. The full posting is on the employer's page: use Apply. " : ''}Job data from <a href={feedOf(job)!.url} target="_blank" rel="noopener noreferrer">{feedOf(job)!.name}</a>.</p>}
        </section>

        <aside className="jd-side" aria-label="How you match">
          {m ? (
            <div className="card jd-match">
              <div className="row" style={{ justifyContent: 'space-between' }}><h3>Your match</h3><Score job={job} /></div>
              {total > 0 && <p className="muted">Your resume covers {m.matched.length} of {total} skills this role lists.</p>}
              {m.matched.length > 0 && <><h4>You have</h4><div className="jc-skills">{m.matched.map((k) => <span key={k} className="sk have"><Icon name="check" size={11} /> {skillLabel(k)}</span>)}</div></>}
              {m.missing.length > 0 && <><h4>Not on your resume</h4><div className="jc-skills">{m.missing.map((k) => <span key={k} className="sk lack">{skillLabel(k)}</span>)}</div><p className="faint" style={{ fontSize: '0.82rem' }}>Add these only where they are true. The <Link to="/writer">Writer</Link> can help you place them.</p></>}
            </div>
          ) : (
            <div className="card jd-match"><h3>Your match</h3><p className="muted">Score your resume to see how well you fit this role and what is missing.</p><Link className="btn sm" to="/score">Score my resume</Link></div>
          )}
        </aside>
      </div>

      <div className="jd-bar"><a className="btn dark" href={job.url} target="_blank" rel="noopener noreferrer" onClick={() => apply(job, 'detail_bar')}>Apply <Icon name="external" size={14} /></a></div>
    </div>
  )
}
