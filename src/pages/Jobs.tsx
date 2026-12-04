import { useEffect, useMemo, useRef, useState } from 'react'
import { profileFromReport } from '@ats'
import { Link } from 'react-router-dom'
import { TRACKS } from '../lib/g/data'
import { useApp } from '../state/app'
import { ApiError, type Job } from '../lib/types'
import { Icon } from '../components/Icon'
import { AuthPrompt, LockCard } from '../components/Paywall'
import { postedLabel } from '../lib/util'
import '../styles/jobs.css'
import { Facts, Logo, Score, Skills, LEVELS, MODES } from '../components/jobs/parts'
import { cachedJobs, loadJobs } from '../lib/jobsStore'
import { citiesOf } from '../lib/cities'
import { LEVELS as LEVEL_OPTIONS } from '../lib/g/data'
import { useViewed } from '../lib/viewedJobs'
import { track as trackEvent, trackOnce } from '../lib/analytics'

const PAGE = 15
const LEVEL_ORDER = ['apm', 'pm', 'senior', 'lead']
type Market = 'all' | 'US' | 'IN'

/** Best guess of where the person is, with no network call: the time zone their device is set to. */
function guessMarket(): Market {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || ''
    if (/^Asia\/(Kolkata|Calcutta)$/.test(tz)) return 'IN'
    if (/^America\//.test(tz) || /^US\//.test(tz) || tz === 'Pacific/Honolulu') return 'US'
  } catch { /* no Intl: fall through */ }
  return 'all'
}
const KEY_MARKET = 'pr.jobs.market'
const savedMarket = (): Market | null => { try { const v = localStorage.getItem(KEY_MARKET); return v === 'US' || v === 'IN' || v === 'all' ? v : null } catch { return null } }

/** The free preview: how well it fits, without the apply link. */
function MatchLine({ job }: { job: Job }) {
  if (!job.match) return null
  const { score, matched, missing } = job.match
  const total = matched.length + missing.length
  return (
    <div className="row" style={{ gap: 8, marginTop: 8, flexWrap: 'wrap' }}>
      <span className={`chip ${score >= 70 ? 'good' : score >= 45 ? 'accent' : ''}`}>{score}% match</span>
      {total > 0 && <span className="faint" style={{ fontSize: '0.85rem' }}>You cover {matched.length} of {total} skills.</span>}
    </div>
  )
}

function JobCard({ job, idx = 0, position }: { idx?: number; job: Job; position: number }) {
  const { user } = useApp()
  const { isViewed, mark } = useViewed(user?.id)
  return (
    <article className={`jc ${isViewed(job.id) ? 'is-viewed' : ''}`} style={{ ['--i' as string]: Math.min(idx, 12) }}>
      <Link to={`/jobs/${encodeURIComponent(job.id)}`} className="jc-main" aria-label={`${job.title}, ${job.company}`} state={{ from: 'list', position }}>
        <Logo company={job.company} />
        <div className="jc-body">
          <h3 className="jc-title">{job.title}</h3>
          <div className="jc-sub">{job.company}<span aria-hidden="true"> · </span><span style={{ display: 'inline-block' }}><Icon name="pin" size={12} /> {job.location || job.country}</span></div>
          <Facts job={job} />
          <Skills job={job} />
        </div>
        <Score job={job} />
      </Link>
      <a className="btn sm dark jc-apply" href={job.url} target="_blank" rel="noopener noreferrer" onClick={() => { mark(job.id); trackEvent('job_apply_clicked', { job_id: job.id, company: job.company, level: job.level ?? null, match: job.match?.score ?? null, source: 'list' }) }}>Apply <Icon name="external" size={14} /></a>
    </article>
  )
}

export default function Jobs() {
  const { user, ent, api, openAuth, prefs, toast, ready } = useApp()
  const [jobs, setJobs] = useState<Job[] | null>(() => (user ? cachedJobs(user.id) : null))
  const [loading, setLoading] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [counts, setCounts] = useState<{ US: number; IN: number; total: number } | null>(null)
  // Start on the person's own market: what they chose last time, else the currency their resume set, else where their device says they are.
  const home: Market = savedMarket() ?? (prefs.currency === 'INR' ? 'IN' : prefs.currency === 'USD' ? 'US' : guessMarket())
  const [country, setCountry] = useState<Market>(home)
  const [countryTouched, setCountryTouched] = useState(false)
  useEffect(() => { if (!countryTouched) setCountry(home) }, [home, countryTouched])
  const pickMarket = (m: Market) => { trackEvent('jobs_filtered', { filter: 'market', value: m }); setCountryTouched(true); setCountry(m); try { localStorage.setItem(KEY_MARKET, m) } catch { /* private mode */ } }
  const [page, setPage] = useState(Number(((): string => { try { return JSON.parse(sessionStorage.getItem('pr.jobs.view') || '{}').page ?? '1' } catch { return '1' } })()) || 1)
  const top = useRef<HTMLDivElement>(null)
  const saved = useRef<Record<string, any>>((() => { try { return JSON.parse(sessionStorage.getItem('pr.jobs.view') || '{}') } catch { return {} } })())
  const [track, setTrack] = useState<string>(saved.current.track ?? 'all')
  const [fopen, setFopen] = useState(false)
  const [peek, setPeek] = useState<Job[]>([])
  const [level, setLevel] = useState<string>(saved.current.level ?? 'all')
  const [mode, setMode] = useState<string>(saved.current.mode ?? 'all')
  const [city, setCity] = useState<string>(saved.current.city ?? 'all')
  const [q, setQ] = useState(saved.current.q ?? '')
  const activeFilters = [level, track, mode, city].filter((v) => v !== 'all').length
  const [fromResume, setFromResume] = useState(false)
  const [levelFromResume, setLevelFromResume] = useState(false) // the level came from the resume, so roles one step either side still count
  const chosen = useRef(saved.current.chosen === true) // set once the person changes a filter themselves; only then are filters remembered

  const fetchJobs = () => {
    if (!api || !user || !ent.active) return
    setLoading(true)
    setLoadError(null)
    loadJobs(api, user.id)
      .then((list) => setJobs(list))
      .catch((e) => {
        setLoadError(e instanceof ApiError ? e.message : 'Could not load jobs. Please try again.')
        if (!(e instanceof ApiError)) toast('Could not load jobs', 'err')
      })
      .finally(() => setLoading(false))
  }

  useEffect(() => {
    if (!api) return
    api.jobCounts().then(setCounts).catch(() => {})
  }, [api])
  useEffect(() => {
    if (!api || !user || ent.active) return
    api.peekMatches().then(setPeek).catch(() => {})
  }, [api, user?.id, ent.active])
  useEffect(() => {
    fetchJobs()
  }, [api, user?.id, ent.active])

  // Level and focus start from the person's scored resume, so roles that do not fit them are not shown. A choice they made earlier wins.
  useEffect(() => {
    if (!api || !user || !ent.active) return
    if (chosen.current) return
    let live = true
    api.getLatestScan().then((s) => {
      if (!live || !s) return
      const prof = profileFromReport(s.report)
      const picked = LEVEL_OPTIONS.find((l) => l.label === s.picks.level)?.v // the score page stores the level's name
      const lv = picked ?? prof.level
      const tr = s.picks.track && TRACKS.some((t) => t.v === s.picks.track) ? s.picks.track : prof.track
      setLevel((cur) => { if (cur === 'all' && lv in LEVELS) { setLevelFromResume(true); return lv } return cur })
      setTrack((cur) => (cur === 'all' && tr ? tr : cur))
      setFromResume(true)
    }).catch(() => {})
    return () => { live = false }
  }, [api, user?.id, ent.active])

  const clearFilters = () => {
    trackEvent('jobs_filtered', { filter: 'clear', value: 'all' })
    chosen.current = true
    setLevelFromResume(false)
    pickMarket('all')
    setLevel('all')
    setTrack('all')
    setMode('all')
    setCity('all')
    setQ('')
  }

  const hasMatch = (jobs ?? []).some((j) => j.match)
  const shown = useMemo(() => {
    const list = (jobs ?? []).filter((j) => (country === 'all' || j.market === 'remote_global' || j.country === country) && (level === 'all' || !j.level || (levelFromResume ? Math.abs(LEVEL_ORDER.indexOf(j.level) - LEVEL_ORDER.indexOf(level)) <= 1 : j.level === level)) && (mode === 'all' || j.workMode === mode) && (city === 'all' || citiesOf(j.location).includes(city)) && (track === 'all' || !j.track || j.track === 'generalist' || j.track === track) && (!q || `${j.title} ${j.company} ${j.location}`.toLowerCase().includes(q.toLowerCase())))
    const by = hasMatch ? (x: Job, y: Job) => (y.match?.score ?? -1) - (x.match?.score ?? -1) : (x: Job, y: Job) => new Date(y.postedAt ?? y.postedOn).getTime() - new Date(x.postedAt ?? x.postedOn).getTime()
    return [...list].sort(by)
  }, [jobs, country, level, levelFromResume, mode, track, city, q, hasMatch])
  // Cities of the roles in the chosen market, most roles first.
  const cityOptions = useMemo(() => {
    const n = new Map<string, number>()
    for (const j of jobs ?? []) {
      if (!(country === 'all' || j.market === 'remote_global' || j.country === country)) continue
      for (const c of citiesOf(j.location)) n.set(c, (n.get(c) ?? 0) + 1)
    }
    return [...n.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
  }, [jobs, country])
  useEffect(() => { if (city !== 'all' && jobs && !cityOptions.some(([c]) => c === city)) setCity('all') }, [cityOptions, city, jobs])
  const firstRun = useRef(true)
  useEffect(() => { if (firstRun.current) { firstRun.current = false; return } setPage(1) }, [country, level, mode, track, city, q])
  useEffect(() => { try { sessionStorage.setItem('pr.jobs.view', JSON.stringify({ level, track, mode, city, q, page, chosen: chosen.current })) } catch { /* private mode */ } }, [level, track, mode, city, q, page])
  const pages = Math.max(1, Math.ceil(shown.length / PAGE))
  const cur = Math.min(page, pages)
  const visible = shown.slice((cur - 1) * PAGE, cur * PAGE)
  const filtered = (filter: string, value: string) => trackEvent('jobs_filtered', { filter, value })
  useEffect(() => {
    if (!user || !ready) return
    if (!ent.active) { trackOnce('jobs_viewed:locked', 'jobs_viewed', { count: counts?.total ?? 0, matched: peek.length > 0, locked: true }); return }
    if (jobs) trackOnce('jobs_viewed', 'jobs_viewed', { count: jobs.length, matched: hasMatch, locked: false })
  }, [user, ready, ent.active, jobs, hasMatch])
  const go = (n: number) => { trackEvent('jobs_filtered', { filter: 'page', value: String(n) }); setPage(n); top.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }) }
  const open = (j: Job) => j.market === 'remote_global'
  const inCount = (jobs ?? []).filter((j) => j.country === 'IN' || open(j)).length
  const usCount = (jobs ?? []).filter((j) => j.country === 'US' || open(j)).length

  if (!ready) return <div className="page"><div className="skeleton" style={{ height: 320 }} /></div>

  const header = (
    <div className="page-head">
      <div>
        <span className="chip accent"><Icon name="zap" size={12} /> Straight from company job boards</span>
        <h1 style={{ fontSize: 'clamp(2rem,4.5vw,3.2rem)', marginTop: 10 }}>Early Access Jobs</h1>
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
                <div className="job" key={i}><div><div className="t">Senior Product Manager</div><div className="muted">Company name</div></div></div>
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
      {jobs && !hasMatch && (
        <div className="callout" style={{ marginBottom: 14 }}>
          <Icon name="score" size={18} /> <span>Score your resume to see how well each role fits you.</span>
          <Link className="btn sm" to="/score">Score my resume</Link>
        </div>
      )}
      {(
        <>
          <div className="jf">
            <select className="select jf-market" value={country} onChange={(e) => pickMarket(e.target.value as Market)} aria-label="Location">
              <option value="IN">India ({inCount})</option>
              <option value="US">United States ({usCount})</option>
              <option value="all">All markets ({(jobs ?? []).length})</option>
            </select>
            <button type="button" className={`jf-btn ${activeFilters ? 'on' : ''}`} aria-expanded={fopen} aria-controls="jf-panel" onClick={() => { if (!fopen) filtered('panel', 'opened'); setFopen((v) => !v) }}>
              <Icon name="filter" size={15} /> Filters{activeFilters > 0 && <b>{activeFilters}</b>}
            </button>
            <div className={`jf-panel ${fopen ? 'open' : ''}`} id="jf-panel">
              <select className="select" value={level} onChange={(e) => { chosen.current = true; filtered('level', e.target.value); setLevelFromResume(false); setLevel(e.target.value) }} aria-label="Level">
                <option value="all">Any level</option>
                {Object.entries(LEVELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
              <select className="select" value={city} onChange={(e) => { chosen.current = true; filtered('city', e.target.value); setCity(e.target.value) }} aria-label="City">
                <option value="all">Any city</option>
                {cityOptions.map(([c, n]) => <option key={c} value={c}>{c} ({n})</option>)}
              </select>
              <select className="select" value={track} onChange={(e) => { chosen.current = true; filtered('focus', e.target.value); setTrack(e.target.value) }} aria-label="PM focus">
                <option value="all">Any focus</option>
                {TRACKS.map((t) => <option key={t.v} value={t.v}>{t.label}</option>)}
              </select>
              <select className="select" value={mode} onChange={(e) => { chosen.current = true; filtered('work_mode', e.target.value); setMode(e.target.value) }} aria-label="Work mode">
                <option value="all">Any work mode</option>
                {Object.entries(MODES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </div>
            <input className="input jf-q" placeholder="Search title, company, city…" value={q} onChange={(e) => { chosen.current = true; setQ(e.target.value) }} aria-label="Search jobs" onBlur={() => { if (q.trim()) filtered('search', 'used') }} />
          </div>
          {!jobs && !loadError ? (
            <div className="skeleton" style={{ height: 260 }} />
          ) : loadError ? (
            <div className="card stack" style={{ textAlign: 'center', justifyItems: 'center', padding: '2rem 1.2rem' }}>
              <p className="muted">{loadError}</p>
              <button className="btn sm" onClick={fetchJobs}>Try again</button>
            </div>
          ) : shown.length === 0 ? (
            jobs!.length === 0 ? (
              <div className="card stack" style={{ textAlign: 'center', justifyItems: 'center', padding: '2.2rem 1.2rem' }}>
                <Icon name="clock" size={28} />
                <h3>The first batch is on its way</h3>
                <p className="muted" style={{ maxWidth: '34em' }}>New PM roles are collected from company job boards twice a day for the US, India and remote. Each role stays for 72 hours after it is posted, then it is removed.</p>
                <p className="faint" style={{ fontSize: '0.9rem' }}>Meanwhile, tighten your resume in the Writer or pick a path in Learn.</p>
              </div>
            ) : (
              <div className="card soft row" style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
                <span>No jobs match these filters. Try clearing a filter or the search box.</span>
                <button className="btn sm ghost" onClick={clearFilters}>Clear filters</button>
              </div>
            )
          ) : <>
            <div className="jc-count" ref={top}>{shown.length} {shown.length === 1 ? 'role' : 'roles'}{shown.length > PAGE ? ` · showing ${(cur - 1) * PAGE + 1}–${Math.min(cur * PAGE, shown.length)}` : ''}{fromResume && (level !== 'all' || track !== 'all') ? ' · level and focus are set from your resume' : ''}</div>
            <div className="jc-list">{visible.map((j, i) => <JobCard key={j.id} idx={i} job={j} position={(cur - 1) * PAGE + i + 1} />)}</div>
            {pages > 1 && (
              <nav className="jc-pager" aria-label="Pages">
                <button className="btn sm ghost" disabled={cur === 1} onClick={() => go(cur - 1)}>Previous</button>
                {Array.from({ length: pages }, (_, i) => i + 1).map((n) => <button key={n} className={`pg ${n === cur ? 'on' : ''}`} aria-current={n === cur ? 'page' : undefined} onClick={() => go(n)}>{n}</button>)}
                <button className="btn sm ghost" disabled={cur === pages} onClick={() => go(cur + 1)}>Next</button>
              </nav>
            )}
          </>}
        </>
      )}
    </div>
  )
}
