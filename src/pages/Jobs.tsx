import { useEffect, useMemo, useRef, useState } from 'react'
import { profileFromReport } from '@ats'
import { Link } from 'react-router-dom'
import { TRACKS } from '../lib/g/data'
import { useApp } from '../state/app'
import { ApiError, type Job } from '../lib/types'
import { Icon } from '../components/Icon'
import { AuthPrompt, LockCard } from '../components/Paywall'
import '../styles/jobs.css'
import { FactLine, Fit, Logo, SkillLine, LEVELS, MODES, ago, feedOf, payUsd } from '../components/jobs/parts'
import { FilterMenu } from '../components/jobs/FilterMenu'
import { cachedJobs, loadJobs } from '../lib/jobsStore'
import { citiesOf } from '../lib/cities'
import { LEVELS as LEVEL_OPTIONS } from '../lib/g/data'
import { useViewed } from '../lib/viewedJobs'
import { track as trackEvent, trackOnce } from '../lib/analytics'
import { PageLoader } from '../components/Loader'
import { JobSieve, type SieveItem } from '../components/jobs/JobSieve'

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

/** One role: logo, title, company and age, one line of facts, skills; fit in its own column. The whole row opens the role. */
function JobRow({ job, idx = 0, position }: { idx?: number; job: Job; position: number }) {
  const { user } = useApp()
  const { isViewed, mark } = useViewed(user?.id)
  const viewed = isViewed(job.id)
  const a = ago(job)
  const feed = feedOf(job)
  return (
    <article className={`jr ${viewed ? 'viewed' : ''} ${job.match ? '' : 'nofit'}`} style={{ ['--i' as string]: Math.min(idx, 12) }}>
      <Logo job={job} />
      <div className="jr-main">
        <h3 className="jr-t"><Link to={`/jobs/${encodeURIComponent(job.id)}`} className="jr-link" state={{ from: 'list', position }}>{job.title}</Link></h3>
        <div className="jr-co">
          <strong>{job.company}</strong>
          <span className={`jr-age ${a.fresh ? 'new' : ''}`}>{a.fresh ? 'New · ' : ''}{a.label}</span>
          {feed && <span className="jr-tag" title={`This role comes from ${feed.name}`}>via {feed.name}</span>}
          {viewed && <span className="jr-tag" title="You clicked Apply on this role"><Icon name="eye" size={12} /> Viewed</span>}
          {job.sample && <span className="jr-tag">Sample</span>}
        </div>
        <FactLine job={job} />
        <SkillLine job={job} />
      </div>
      <Fit job={job} />
      <a className="jr-apply" href={job.url} target="_blank" rel="noopener noreferrer" onClick={() => { mark(job.id); trackEvent('job_apply_clicked', { job_id: job.id, company: job.company, level: job.level ?? null, match: job.match?.score ?? null, source: 'list' }) }}>Apply <Icon name="external" size={13} /><span className="sr-only"> to {job.title} at {job.company}</span></a>
    </article>
  )
}

type Sort = 'fit' | 'new' | 'pay'

export default function Jobs() {
  const { user, ent, api, openAuth, prefs, toast, ready } = useApp()
  const [jobs, setJobs] = useState<Job[] | null>(() => (user ? cachedJobs(user.id) : null))
  const [loading, setLoading] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)
  // The sieve plays for at least 3.5 s when the page opens (longer if jobs are still loading) and 1.5 s after a filter change.
  const [sieveEnd, setSieveEnd] = useState(() => Date.now() + 3500)
  const [sieveOn, setSieveOn] = useState(true)
  const [sieveRun, setSieveRun] = useState(0)
  const resift = () => { setSieveEnd(Date.now() + 1500); setSieveOn(true); setSieveRun((n) => n + 1) }
  const [counts, setCounts] = useState<{ US: number; IN: number; total: number } | null>(null)
  // Start on the person's own market: what they chose last time, else the currency their resume set, else where their device says they are.
  const home: Market = savedMarket() ?? (prefs.currency === 'INR' ? 'IN' : prefs.currency === 'USD' ? 'US' : guessMarket())
  const [country, setCountry] = useState<Market>(home)
  const [countryTouched, setCountryTouched] = useState(false)
  useEffect(() => { if (!countryTouched) setCountry(home) }, [home, countryTouched])
  const pickMarket = (m: Market) => { resift(); trackEvent('jobs_filtered', { filter: 'market', value: m }); setCountryTouched(true); setCountry(m); try { localStorage.setItem(KEY_MARKET, m) } catch { /* private mode */ } }
  const [page, setPage] = useState(Number(((): string => { try { return JSON.parse(sessionStorage.getItem('pr.jobs.view') || '{}').page ?? '1' } catch { return '1' } })()) || 1)
  const top = useRef<HTMLDivElement>(null)
  const saved = useRef<Record<string, any>>((() => { try { return JSON.parse(sessionStorage.getItem('pr.jobs.view') || '{}') } catch { return {} } })())
  const [track, setTrack] = useState<string>(saved.current.track ?? 'all')
  const [menu, setMenu] = useState<string | null>(null)
  const [sortBy, setSortBy] = useState<Sort | null>(saved.current.sort ?? null)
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
  const sort: Sort = sortBy ?? (hasMatch ? 'fit' : 'new')
  // Each filter on its own, so a menu can count roles with every other filter applied.
  const tests = useMemo(() => ({
    market: (j: Job) => country === 'all' || j.market === 'remote_global' || j.country === country,
    level: (j: Job, v = level) => v === 'all' || !j.level || (levelFromResume && v === level ? Math.abs(LEVEL_ORDER.indexOf(j.level) - LEVEL_ORDER.indexOf(v)) <= 1 : j.level === v),
    mode: (j: Job, v = mode) => v === 'all' || j.workMode === v,
    city: (j: Job, v = city) => v === 'all' || citiesOf(j.location).includes(v),
    track: (j: Job, v = track) => v === 'all' || !j.track || j.track === 'generalist' || j.track === v,
    q: (j: Job) => !q || `${j.title} ${j.company} ${j.location}`.toLowerCase().includes(q.toLowerCase()),
  }), [country, level, levelFromResume, mode, city, track, q])
  type Key = keyof typeof tests
  const passes = (j: Job, skip?: Key) => (Object.keys(tests) as Key[]).every((k) => k === skip || tests[k](j))
  const countFor = (key: 'level' | 'mode' | 'city' | 'track', v: string) => (jobs ?? []).filter((j) => passes(j, key) && tests[key](j, v)).length
  const shown = useMemo(() => {
    const list = (jobs ?? []).filter((j) => passes(j))
    const newest = (x: Job, y: Job) => new Date(y.postedAt ?? y.postedOn).getTime() - new Date(x.postedAt ?? x.postedOn).getTime()
    const by = sort === 'fit' ? (x: Job, y: Job) => (y.match?.score ?? -1) - (x.match?.score ?? -1) || newest(x, y) : sort === 'pay' ? (x: Job, y: Job) => payUsd(y) - payUsd(x) || newest(x, y) : newest
    return [...list].sort(by)
  }, [jobs, tests, sort])
  useEffect(() => {
    if (!sieveOn) return
    const t = window.setTimeout(() => { if (jobs || loadError) setSieveOn(false) }, Math.max(0, sieveEnd - Date.now()))
    return () => window.clearTimeout(t)
  }, [sieveOn, sieveEnd, jobs, loadError])
  const sievePool = useMemo<SieveItem[]>(() => {
    const fit = new Set(shown.map((j) => j.id))
    return (jobs ?? []).slice(0, 300).map((j) => ({ t: j.title, c: j.company, yes: fit.has(j.id) }))
  }, [jobs, shown])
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
  useEffect(() => { if (firstRun.current) { firstRun.current = false; return } setPage(1) }, [country, level, mode, track, city, q, sort])
  useEffect(() => { try { sessionStorage.setItem('pr.jobs.view', JSON.stringify({ level, track, mode, city, q, page, sort: sortBy, chosen: chosen.current })) } catch { /* private mode */ } }, [level, track, mode, city, q, page, sortBy])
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

  if (!ready) return <div className="page"><PageLoader /></div>

  const header = (
    <div className="page-head">
      <div>
        <h1>Early Access Jobs</h1>
        <p>Straight from company job boards.</p>
      </div>
    </div>
  )

  if (!user) return <div className="page">{header}<AuthPrompt title="Sign in to see Early Access Jobs" body="Sign in, score your resume, and we rank every role by how well it fits you." onSignIn={() => openAuth('Sign in to see Early Access Jobs.')} /></div>
  if (!ent.active) return <div className="page">{header}<LockCard feature="jobs" /></div>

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
            <div className="jf-row">
              <label className="jf-search">
                <Icon name="search" size={17} />
                <input type="search" placeholder="Search title, company or city" value={q} onChange={(e) => { chosen.current = true; setQ(e.target.value) }} aria-label="Search jobs" onBlur={() => { if (q.trim()) filtered('search', 'used') }} />
              </label>
              <div className="jf-market" role="group" aria-label="Market">
                {([['IN', 'India', inCount], ['US', 'US', usCount], ['all', 'All', (jobs ?? []).length]] as const).map(([k, label, n]) => (
                  <button key={k} type="button" aria-pressed={country === k} onClick={() => pickMarket(k)}>{label}<i>{n}</i></button>
                ))}
              </div>
            </div>
            <div className="jf-pills">
              <FilterMenu id="level" name="Level" value={level} anyLabel="Any level" open={menu === 'level'} onOpen={setMenu} fromResume={levelFromResume}
                note={levelFromResume ? 'Set from your resume, with one level either side. Pick one to see only that level.' : undefined}
                options={Object.entries(LEVELS).map(([k, v]) => ({ v: k, label: v, count: countFor('level', k) }))}
                onPick={(v) => { chosen.current = true; filtered('level', v); setLevelFromResume(false); setLevel(v); resift() }} />
              <FilterMenu id="track" name="Focus" value={track} anyLabel="Any focus" open={menu === 'track'} onOpen={setMenu} fromResume={fromResume && track !== 'all'}
                options={TRACKS.map((t) => ({ v: t.v, label: t.label, count: countFor('track', t.v) }))}
                onPick={(v) => { chosen.current = true; filtered('focus', v); setTrack(v); resift() }} />
              <FilterMenu id="city" name="City" value={city} anyLabel="Any city" open={menu === 'city'} onOpen={setMenu}
                options={cityOptions.slice(0, 30).map(([c]) => ({ v: c, label: c, count: countFor('city', c) }))}
                onPick={(v) => { chosen.current = true; filtered('city', v); setCity(v); resift() }} />
              <FilterMenu id="mode" name="Work mode" value={mode} anyLabel="Any work mode" open={menu === 'mode'} onOpen={setMenu}
                options={Object.entries(MODES).map(([k, v]) => ({ v: k, label: v, count: countFor('mode', k) }))}
                onPick={(v) => { chosen.current = true; filtered('work_mode', v); setMode(v); resift() }} />
              {activeFilters > 0 && <button type="button" className="jf-clear" onClick={clearFilters}>Clear</button>}
              <span className="jf-sep" aria-hidden="true" />
              <FilterMenu id="sort" name="Sort" sort value={sort} open={menu === 'sort'} onOpen={setMenu}
                options={[...(hasMatch ? [{ v: 'fit', label: 'Best fit' }] : []), { v: 'new', label: 'Newest' }, ...((jobs ?? []).some((j) => j.salary) ? [{ v: 'pay', label: 'Highest pay' }] : [])]}
                onPick={(v) => { filtered('sort', v); setSortBy(v as Sort) }} />
            </div>
          </div>
          {loadError ? (
            <div className="card stack" style={{ textAlign: 'center', justifyItems: 'center', padding: '2rem 1.2rem' }}>
              <p className="muted">{loadError}</p>
              <button className="btn sm" onClick={fetchJobs}>Try again</button>
            </div>
          ) : sieveOn || !jobs ? (
            <JobSieve gates={[level === 'all' ? 'Any level' : LEVELS[level as keyof typeof LEVELS] ?? 'Level', track === 'all' ? 'Any focus' : TRACKS.find((t) => t.v === track)?.label ?? 'Focus', 'Region']} pool={sievePool} />
          ) : shown.length === 0 ? (
            jobs.length === 0 ? (
              <div className="card stack" style={{ textAlign: 'center', justifyItems: 'center', padding: '2.2rem 1.2rem' }}>
                <Icon name="clock" size={28} />
                <h3>The first batch is on its way</h3>
                <p className="muted" style={{ maxWidth: '34em' }}>New PM roles are collected from company job boards twice a day for the US, India and remote. Each role stays for 72 hours after it is posted, then it is removed.</p>
                <p className="faint" style={{ fontSize: '0.9rem' }}>Meanwhile, tighten your resume in the Resume Builder or pick a path in the PM Library.</p>
              </div>
            ) : (
              <div className="card soft row" style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
                <span>No jobs match these filters. Try clearing a filter or the search box.</span>
                <button className="btn sm ghost" onClick={clearFilters}>Clear filters</button>
              </div>
            )
          ) : <>
            <div className="jf-sum" ref={top}>
              <span><b>{shown.length} {shown.length === 1 ? 'role' : 'roles'}</b> {sort === 'fit' ? 'ranked by fit to your resume' : sort === 'pay' ? 'with the highest pay first' : 'newest first'}{shown.length > PAGE ? ` · ${(cur - 1) * PAGE + 1}–${Math.min(cur * PAGE, shown.length)} shown` : ''}</span>
              {fromResume && (levelFromResume || track !== 'all') && <span className="jf-note"><Icon name="sparkle" size={12} /> {levelFromResume && track !== 'all' ? 'Level and focus' : levelFromResume ? 'Level' : 'Focus'} set from your resume</span>}
            </div>
            <div className="jr-list rise" key={sieveRun}>{visible.map((j, i) => <JobRow key={j.id} idx={i} job={j} position={(cur - 1) * PAGE + i + 1} />)}</div>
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
