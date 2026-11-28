import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { skillLabel } from '@ats'
import { TRACKS } from '../lib/g/data'
import { useApp } from '../state/app'
import { ApiError, type Job } from '../lib/types'
import { Icon } from '../components/Icon'
import { AuthPrompt, LockCard } from '../components/Paywall'
import { nextDrop, postedLabel } from '../lib/util'

const TONES = ['#ffd6c9', '#d4c8ff', '#c9f0dd', '#ffe9a8', '#cfe0ff', '#ffd1e8']
const tone = (s: string) => TONES[[...s].reduce((a, c) => a + c.charCodeAt(0), 0) % TONES.length]
const LEVELS = { apm: 'APM / Entry', pm: 'PM', senior: 'Senior', lead: 'Lead / Group+' } as const
const MODES = { remote: 'Remote', hybrid: 'Hybrid', onsite: 'On-site' } as const
const NEW_MS = 72 * 3600 * 1000
const isNew = (j: Job) => Date.now() - new Date(j.postedAt ?? j.postedOn).getTime() < NEW_MS
const money = (j: Job) => (j.salary ? (j.salary.currency === 'INR' ? `₹${j.salary.min}–${j.salary.max}L` : `$${j.salary.min}–${j.salary.max}k`) : null)

function MatchLine({ job }: { job: Job }) {
  if (!job.match) return null
  const { score, matched, missing } = job.match
  const total = matched.length + missing.length
  return (
    <div className="row" style={{ gap: 8, marginTop: 8, flexWrap: 'wrap' }}>
      <span className={`chip ${score >= 70 ? 'good' : score >= 45 ? 'accent' : ''}`} title="Skills, focus, pay and freshness compared with your latest resume">{score}% match</span>
      {total > 0 && (
        <span className="faint" style={{ fontSize: '0.85rem' }}>
          {missing.length === 0 ? 'Your resume covers every skill listed.' : `You cover ${matched.length} of ${total} skills. Missing: ${missing.slice(0, 3).map(skillLabel).join(', ')}${missing.length > 3 ? '…' : ''}`}
        </span>
      )}
    </div>
  )
}

function JobCard({ job, idx = 0 }: { idx?: number; job: Job }) {
  return (
    <article className="job" style={{ ['--i' as string]: Math.min(idx, 12) }}>
      <div className="logo-tile" style={{ background: tone(job.company) }} aria-hidden="true">{job.company[0]}</div>
      <div>
        <div className="t">{job.title}</div>
        <div className="muted">{job.company}</div>
        <div className="row" style={{ gap: 6, marginTop: 6 }}>
          <span className="chip"><Icon name="pin" size={12} /> {job.location || job.country}</span>
          {job.workMode && <span className="chip">{MODES[job.workMode]}</span>}
          {job.level && <span className="chip">{LEVELS[job.level]}</span>}
          <span className={`chip ${isNew(job) ? 'good' : ''}`}><Icon name="clock" size={12} /> {postedLabel(job.postedOn)}{isNew(job) ? ' · new' : ''}</span>
          {money(job) && <span className="chip">{money(job)}</span>}
          {job.sample && <span className="chip warn">sample</span>}
        </div>
        <MatchLine job={job} />
      </div>
      <div className="acts">
        <a className="btn sm dark" href={job.url} target="_blank" rel="noopener noreferrer">
          Apply <Icon name="external" size={14} />
        </a>
      </div>
    </article>
  )
}

export default function Jobs() {
  const { user, ent, api, openAuth, prefs, toast, ready } = useApp()
  const [jobs, setJobs] = useState<Job[] | null>(null)
  const [loading, setLoading] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [counts, setCounts] = useState<{ US: number; IN: number; total: number } | null>(null)
  // The feed is scoped to the person's market, read from the currency their resume set. A role open to anyone appears in both.
  const home: 'all' | 'US' | 'IN' = prefs.currency === 'INR' ? 'IN' : prefs.currency === 'USD' ? 'US' : 'all'
  const [country, setCountry] = useState<'all' | 'US' | 'IN'>(home)
  const [countryTouched, setCountryTouched] = useState(false)
  useEffect(() => { if (!countryTouched) setCountry(home) }, [home, countryTouched])
  const [track, setTrack] = useState<string>('all')
  const [sort, setSort] = useState<'match' | 'new'>('match')
  const [peek, setPeek] = useState<Job[]>([])
  const [level, setLevel] = useState<string>('all')
  const [mode, setMode] = useState<string>('all')
  const [q, setQ] = useState('')
  const [drop, setDrop] = useState(nextDrop())

  const loadJobs = () => {
    if (!api || !user || !ent.active) return
    setLoading(true)
    setLoadError(null)
    api
      .listJobs()
      .then((list) => setJobs(list))
      .catch((e) => {
        setLoadError(e instanceof ApiError ? e.message : 'Could not load jobs. Please try again.')
        if (!(e instanceof ApiError)) toast('Could not load jobs', 'err')
      })
      .finally(() => setLoading(false))
  }

  useEffect(() => {
    const t = setInterval(() => setDrop(nextDrop()), 30000)
    return () => clearInterval(t)
  }, [])
  useEffect(() => {
    if (!api) return
    api.jobCounts().then(setCounts).catch(() => {})
  }, [api])
  useEffect(() => {
    if (!api || !user || ent.active) return
    api.peekMatches().then(setPeek).catch(() => {})
  }, [api, user?.id, ent.active])
  useEffect(() => {
    loadJobs()
  }, [api, user?.id, ent.active])

  const clearFilters = () => {
    setCountryTouched(true)
    setCountry('all')
    setLevel('all')
    setTrack('all')
    setMode('all')
    setQ('')
  }

  const hasMatch = (jobs ?? []).some((j) => j.match)
  const shown = useMemo(() => {
    const list = (jobs ?? []).filter((j) => (country === 'all' || j.market === 'remote_global' || j.country === country) && (level === 'all' || j.level === level) && (mode === 'all' || j.workMode === mode) && (track === 'all' || j.track === track) && (!q || `${j.title} ${j.company} ${j.location}`.toLowerCase().includes(q.toLowerCase())))
    const by = sort === 'match' && hasMatch ? (x: Job, y: Job) => (y.match?.score ?? -1) - (x.match?.score ?? -1) : (x: Job, y: Job) => new Date(y.postedAt ?? y.postedOn).getTime() - new Date(x.postedAt ?? x.postedOn).getTime()
    return [...list].sort(by)
  }, [jobs, country, level, mode, track, q, sort, hasMatch])
  const open = (j: Job) => j.market === 'remote_global'
  const inCount = (jobs ?? []).filter((j) => j.country === 'IN' || open(j)).length
  const usCount = (jobs ?? []).filter((j) => j.country === 'US' || open(j)).length
  const fresh = (jobs ?? []).filter(isNew).length

  if (!ready) return <div className="page"><div className="skeleton" style={{ height: 320 }} /></div>

  const header = (
    <div className="page-head">
      <div>
        <span className="chip accent"><Icon name="zap" size={12} /> Straight from company job boards</span>
        <h1 style={{ fontSize: 'clamp(2rem,4.5vw,3.2rem)', marginTop: 10 }}>Early Access Jobs</h1>
        <p>Product roles from companies' own career pages, collected twice a day and ranked by how well they match your resume. Anything older than two weeks is removed, so the list stays current.</p>
      </div>
    </div>
  )

  if (!user) return <div className="page">{header}<AuthPrompt title="Sign in to see Early Access Jobs" body="Sign in, score your resume, and we rank every role by how well it fits you." onSignIn={() => openAuth('Sign in to see Early Access Jobs.')} /></div>
  if (!ent.active)
    return (
      <div className="page">
        {header}
        <div className="stack">
          {counts && counts.total > 0 && (
            <div className="row">
              <span className="chip good">{counts.total} PM roles live right now</span>
              <span className="chip">{counts.US} United States</span>
              <span className="chip">{counts.IN} India</span>
            </div>
          )}
          {peek.length > 0 ? (
            <div className="stack" style={{ gap: 10 }}>
              <h3 style={{ fontSize: '1.2rem' }}>Your top matches right now</h3>
              <div className="rows">
                {peek.map((j) => (
                  <article className="job" key={j.id}>
                    <div className="logo-tile" style={{ background: tone(j.company) }} aria-hidden="true">{j.company[0]}</div>
                    <div>
                      <div className="t">{j.title}</div>
                      <div className="muted">{j.company}</div>
                      <MatchLine job={j} />
                    </div>
                    <div className="acts"><span className="chip"><Icon name="lock" size={12} /> Unlock to apply</span></div>
                  </article>
                ))}
              </div>
            </div>
          ) : (
            <div className="blur" aria-hidden="true">
              {[0, 1, 2].map((i) => (
                <div className="job" key={i}><div className="logo-tile" style={{ background: TONES[i] }}>★</div><div><div className="t">Senior Product Manager</div><div className="muted">Company name</div></div></div>
              ))}
            </div>
          )}
          <LockCard title="Unlock your matched jobs" body="See every early access PM role from company job boards across the US, India and remote, ranked by how well it matches your resume, with apply links." />
        </div>
      </div>
    )

  return (
    <div className="page">
      {header}
      <div className="drop-banner">
        <Icon name="clock" />
        <span><b>Next update in {drop.h}h {drop.m}m.</b> {fresh > 0 ? `${fresh} role${fresh > 1 ? 's' : ''} posted in the last 3 days. ` : ''}Roles older than 2 weeks are removed automatically.</span>
      </div>
      {jobs && !hasMatch && (
        <div className="callout" style={{ marginBottom: 14 }}>
          <Icon name="score" size={18} /> <span>Score your resume to see how well each role matches you and what you are missing.</span>
          <Link className="btn sm" to="/score">Score my resume</Link>
        </div>
      )}
      {(
        <>
          <div className="filters">
            <select className="select" style={{ width: 'auto' }} value={country} onChange={(e) => { setCountryTouched(true); setCountry(e.target.value as 'all' | 'US' | 'IN') }} aria-label="Location">
              <option value="IN">India ({inCount})</option>
              <option value="US">United States ({usCount})</option>
              <option value="all">Both markets ({(jobs ?? []).length})</option>
            </select>
            <select className="select" style={{ width: 'auto' }} value={level} onChange={(e) => setLevel(e.target.value)} aria-label="Level">
              <option value="all">Any level</option>
              {Object.entries(LEVELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
            <select className="select" style={{ width: 'auto' }} value={track} onChange={(e) => setTrack(e.target.value)} aria-label="PM focus">
              <option value="all">Any focus</option>
              {TRACKS.map((t) => <option key={t.v} value={t.v}>{t.label}</option>)}
            </select>
            {hasMatch && (
              <select className="select" style={{ width: 'auto' }} value={sort} onChange={(e) => setSort(e.target.value as 'match' | 'new')} aria-label="Sort">
                <option value="match">Best match</option>
                <option value="new">Newest</option>
              </select>
            )}
            <select className="select" style={{ width: 'auto' }} value={mode} onChange={(e) => setMode(e.target.value)} aria-label="Work mode">
              <option value="all">Any work mode</option>
              {Object.entries(MODES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
            <input className="input" style={{ flex: 1, minWidth: 180 }} placeholder="Search title, company, city…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search jobs" />
          </div>
          {!jobs && !loadError ? (
            <div className="skeleton" style={{ height: 260 }} />
          ) : loadError ? (
            <div className="card stack" style={{ textAlign: 'center', justifyItems: 'center', padding: '2rem 1.2rem' }}>
              <p className="muted">{loadError}</p>
              <button className="btn sm" onClick={loadJobs}>Try again</button>
            </div>
          ) : shown.length === 0 ? (
            jobs!.length === 0 ? (
              <div className="card stack" style={{ textAlign: 'center', justifyItems: 'center', padding: '2.2rem 1.2rem' }}>
                <Icon name="clock" size={28} />
                <h3>The first batch is on its way</h3>
                <p className="muted" style={{ maxWidth: '34em' }}>New PM roles are collected from company job boards twice a day for the US, India and remote. Anything older than two weeks is removed automatically.</p>
                <p className="faint" style={{ fontSize: '0.9rem' }}>Meanwhile, tighten your resume in the Writer or pick a path in Learn.</p>
              </div>
            ) : (
              <div className="card soft row" style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
                <span>No jobs match these filters. Try clearing a filter or the search box.</span>
                <button className="btn sm ghost" onClick={clearFilters}>Clear filters</button>
              </div>
            )
          ) : <div className="rows">{shown.map((j, i) => <JobCard key={j.id} idx={i} job={j} />)}</div>}
        </>
      )}
    </div>
  )
}
