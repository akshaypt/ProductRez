import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { useApp } from '../state/app'
import type { LatestScan } from '../lib/types'
import { Icon } from '../components/Icon'
import { NavIcon } from '../components/NavIcon'
import { ScoreDashboard } from '../components/score/ScoreDashboard'
import '../styles/score.css'
import { store } from '../lib/util'
import { COMPANIES, CURRENCIES, LEVELS, TRACKS } from '../lib/g/data'
import { collectSubmission } from '../lib/g/collect'
import { SCAN_MS, scanPlan, useScanTimeline, type ScanStage } from '../lib/g/scan'
import { WhyPicks } from '../components/WhyPicks'
import { AiLog } from '../components/g/AiLog'
import '../styles/scan.css'
import { mergePicks } from '../lib/g/autofill'
import { readResume, ResumeReadError, runAnalysis, suggest, type LoadedResume, type Picks, type Why } from '../lib/g/analyze'
import { captureError, fileTypeOf, track, trackOnce } from '../lib/analytics'


export default function Score() {
  const { user, ent, api, prefs, setPrefs, toast, ready } = useApp()
  const nav = useNavigate()
  const [saved, setSaved] = useState<LatestScan | null | undefined>(undefined) // undefined while loading
  const [uploading, setUploading] = useState(false)
  const [loaded, setLoaded] = useState<LoadedResume | null>(null)
  const autoRef = useRef<Picks | null>(null)
  const [auto, setAuto] = useState<Picks | null>(null)
  const [why, setWhy] = useState<Why | null>(null)
  const [picks, setPicks] = useState<Picks>({ level: null, track: null, company: null, currency: prefs.currency })
  const [jd, setJd] = useState('')
  const [showJd, setShowJd] = useState(false)
  const [phase, setPhase] = useState<'idle' | 'reading' | 'running'>('idle')
  const [plan, setPlan] = useState<ScanStage[] | null>(null)
  const view = useScanTimeline(phase === 'running', plan)
  const [over, setOver] = useState(false)
  const [err, setErr] = useState('')
  const input = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!api || !user) return
    api.getLatestScan().then((s) => setSaved(s)).catch(() => setSaved(null))
  }, [api, user])

  const pick = useCallback(async (f: File | undefined | null) => {
    if (!f) return
    setErr(''); setLoaded(null); setPhase('reading')
    try {
      const r = await readResume(f)
      const s = await suggest(r)
      if (s.message) { setErr(s.message); track('resume_upload_failed', { surface: 'score', file_type: fileTypeOf(f), reason: 'not_a_resume' }); return }
      track('resume_uploaded', { surface: 'score', file_type: fileTypeOf(f), size_kb: Math.round(f.size / 1024), pages: r.pageCount, autofilled: !!(s.picks.level || s.picks.track || s.picks.company) })
      const fallback = LEVELS.find((l) => l.v === prefs.stage)?.label ?? 'Product Manager'
      setLoaded(r)
      // Take the previous auto-picks now: the updater below runs later, after the ref has been moved on to the new suggestion.
      const prevAuto = autoRef.current
      setPicks((p) => { const m = mergePicks(p, prevAuto, s.picks); return { ...m, level: m.level ?? fallback } })
      autoRef.current = s.picks; setAuto(s.picks); setWhy(s.why ?? null)
    } catch (e) {
      setErr(e instanceof ResumeReadError ? e.message : 'We could not read that file. Export your resume as a text-based PDF or DOCX and try again.')
      track('resume_upload_failed', { surface: 'score', file_type: fileTypeOf(f), reason: e instanceof ResumeReadError ? 'unreadable' : 'error' })
    } finally {
      setPhase('idle')
    }
  }, [prefs.stage])

  const run = useCallback(async () => {
    if (!loaded || !api) return
    if (!picks.currency) { setErr('Choose the currency for pay, then run the check again.'); track('resume_review_failed', { surface: 'score', reason: 'no_currency' }); return }
    setErr(''); setPhase('running'); setPlan(null)
    const t0 = performance.now()
    track('resume_review_started', { surface: 'score', has_job_description: !!jd.trim(), level: picks.level, track: picks.track, company: picks.company, currency: picks.currency })
    try {
      // The score is ready at once; the review plays for a full read so each stage can show what it found.
      const a = await runAnalysis(loaded, picks, jd)
      collectSubmission(api, a, 'app')
      track('resume_scored', { surface: 'score', score: a.report.overall, level: picks.level, track: picks.track, company: picks.company, market: a.report.contextUsed?.market ?? null, has_job_description: !!jd.trim(), duration_ms: Math.round(performance.now() - t0) })
      setPlan(scanPlan(a.report))
      await new Promise((res) => setTimeout(res, SCAN_MS + 400))
      const scan = { fileName: loaded.name, picks, report: a.report }
      try { await api.saveLatestScan(scan) } catch { toast('Scored, but we could not save it to your account. Try again later.', 'err') }
      setSaved({ ...scan, updatedAt: new Date().toISOString() })
      store.set('pr.writer.import', a.report.parsed)
      setUploading(false); setLoaded(null); setJd(''); setShowJd(false)
    } catch (e) {
      setErr('Something went wrong while scoring. Please try another file.')
      track('resume_review_failed', { surface: 'score', reason: 'analysis_error' })
      captureError(e, { where: 'score_review' })
    } finally {
      setPhase('idle')
    }
  }, [loaded, api, picks, jd, toast])

  // the saved report is the main thing on this page: one view per visit, with the score it shows
  useEffect(() => { if (saved && !uploading) trackOnce(`score:${saved.updatedAt}`, 'report_viewed', { surface: 'score', score: saved.report.overall, signed_in: true, restored: true }) }, [saved, uploading])

  const goWriter = () => {
    if (saved) store.set('pr.writer.import', saved.report.parsed)
    nav('/writer?import=1')
  }

  if (!ready) return <div className="page"><div className="skeleton" style={{ height: 320 }} /></div>
  // Scoring happens on the home page for anyone, so a signed-out visit has nothing to do here.
  if (!user) return <Navigate to="/" replace />
  if (saved === undefined) return <div className="page"><div className="skeleton" style={{ height: 320 }} /></div>

  const showUpload = uploading || !saved
  const when = saved ? new Date(saved.updatedAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : ''
  // A pick as a compact tile: label, value, and the native picker laid over it (so phones get their own picker).
  const tile = (id: 'level' | 'track' | 'company', label: string, opts: { label: string }[]) => (
    <label className={'up-tile' + (auto?.[id] && auto[id] === picks[id] ? ' auto' : '')}>
      <span className="up-tile-k">{label}{auto?.[id] && auto[id] === picks[id] && <i className="up-tile-auto" title="Filled in from your resume"><Icon name="sparkle" size={10} /></i>}</span>
      <span className="up-tile-v"><span>{picks[id] ?? (id === 'level' ? 'Detect from resume' : 'Choose')}</span><Icon name="chevd" size={16} /></span>
      <select value={picks[id] ?? ''} aria-label={label} onChange={(e) => { if (e.target.value) track('resume_pick_changed', { surface: 'score', field: id, value: e.target.value, was_autofilled: !!auto?.[id] && auto[id] === picks[id] }); setPicks({ ...picks, [id]: e.target.value || null }) }}>
        {id === 'level' && <option value="">Detect from my resume</option>}
        {opts.map((o) => <option key={o.label} value={o.label}>{o.label}</option>)}
      </select>
    </label>
  )

  return (
    <div className="page">
      {!(saved && !showUpload) && !(showUpload && phase !== 'running') && (
      <div className="page-head">
        <div>
          <span className="chip good">{ent.active ? 'Pro' : 'Free · scoring is always free'}</span>
          <h1 style={{ fontSize: 'clamp(2rem,4.5vw,3.2rem)', marginTop: 10 }}>PM Resume Score</h1>
          {saved && !showUpload ? (
            <p style={{ overflowWrap: 'anywhere' }}>{saved.fileName} · {[saved.picks.level, saved.picks.track].filter(Boolean).join(' · ')} · saved {when}</p>
          ) : (
            <p>Rated the way a PM hiring manager reads: impact, ownership, product craft, clarity and ATS safety. Your file is read in your browser.</p>
          )}
        </div>
        {saved && !showUpload && (
          <button className="btn ghost" onClick={() => { setUploading(true); setErr('') }}>
            <Icon name="upload" size={18} /> Upload a new resume
          </button>
        )}
      </div>
      )}

      {phase === 'running' ? (
        <div className="card" aria-live="polite" style={{ padding: 'clamp(1.25rem, 4vw, 2.5rem)' }}>
          <h2 style={{ textAlign: 'center', fontSize: '1.7rem' }}>{plan && view.stage >= 0 ? plan[view.stage].title + '…' : 'Reviewing like a hiring manager…'}</h2>
          <div className="scan">
            <div className="scan-doc" aria-hidden="true">
              {Array.from({ length: 19 }, (_, i) => (
                <i key={i} className={`${i === 0 ? 'h' : i === 3 || i === 10 ? 's' : ''} ${i / 19 <= view.pct / 100 ? 'on' : ''}`} style={{ width: i === 0 || i === 3 || i === 10 ? undefined : `${70 + ((i * 37) % 30)}%` }} />
              ))}
              <span className="scan-beam" />
            </div>
            <div>
              <div className="ai-meta"><span>Step {Math.max(1, view.stage + 1)} of {plan?.length ?? 6}</span><span>{view.pct}%</span></div>
              <div className="pipeline" style={{ margin: '0.4rem auto 0' }}>
                {(plan ?? []).map((st, i) => (
                  <div key={st.title} className={`pipe-step ${i < view.stage ? 'done' : i === view.stage ? 'run' : ''}`}>
                    <span className="dot">{i < view.stage && <Icon name="check" size={13} strokeWidth={3} />}</span>
                    {st.title}
                  </div>
                ))}
              </div>
              <AiLog view={view} />
            </div>
          </div>
        </div>
      ) : showUpload ? (
        <div className={'up-solo' + (loaded || saved ? ' compact' : '')}>
        <div className="stack up-main">
          <header className="up-head">
            <div className="up-head-row">
              <h1>{saved ? 'Upload a new resume' : 'Score your resume'}</h1>
              {saved && <button className="link-btn up-cancel" onClick={() => { setUploading(false); setLoaded(null); setErr('') }}>Cancel</button>}
            </div>
            {saved ? <p className="up-replaces">Replaces <b>{saved.fileName}</b> · scored {Math.round(saved.report.overall)}</p>
              : !loaded && <p>Your score, the fixes that matter and your pay range, in 30 seconds.</p>}
          </header>
          <div
            className={`drop up-drop ${over ? 'over' : ''} ${loaded ? 'has' : ''}`}
            role="button"
            tabIndex={0}
            aria-label={loaded ? `Replace ${loaded.name}` : 'Upload your resume'}
            onClick={() => input.current?.click()}
            onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), input.current?.click())}
            onDragOver={(e) => { e.preventDefault(); setOver(true) }}
            onDragLeave={() => setOver(false)}
            onDrop={(e) => { e.preventDefault(); setOver(false); void pick(e.dataTransfer.files[0]) }}
          >
            <input ref={input} type="file" accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document" hidden data-testid="file-input" onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = '' }} />
            {loaded ? (<>
              <span className="up-ic" aria-hidden="true"><Icon name="file" size={20} /><i className="up-ok"><Icon name="check" size={10} strokeWidth={3.5} /></i></span>
              <div className="up-drop-text">
                <div className="big" title={loaded.name}>{phase === 'reading' ? 'Reading your resume…' : loaded.name}</div>
                <span className="muted">{`${Math.round(loaded.size / 1024)} KB${loaded.pageCount ? ` · ${loaded.pageCount} page${loaded.pageCount > 1 ? 's' : ''}` : ''}`}</span>
              </div>
              <span className="up-pick">Replace</span>
            </>) : (<>
              <div className="up-copy">
                <span className="up-ic" aria-hidden="true"><Icon name="upload" size={24} /></span>
                <div className="big">{phase === 'reading' ? 'Reading your resume…' : over ? 'Drop to read it' : <><span className="up-fine">Drop your resume here</span><span className="up-touch">Upload your resume</span></>}</div>
                <span className="muted">PDF or DOCX, up to 5 MB</span>
                <span className="btn up-choose">Choose file</span>
              </div>
              <div className="up-art" aria-hidden="true">
                <div className="up-doc">
                  <i className="h" /><i /><i className="hl bad" /><i /><i className="s" /><i /><i className="hl good" /><i /><i className="s" /><i /><i />
                  <span className="up-beam" />
                </div>
                <div className="up-badge"><span className="up-badge-ring"><b>82</b></span></div>
                <span className="up-chip bad"><Icon name="plus" size={12} strokeWidth={2.6} />Add a metric</span>
                <span className="up-chip good"><Icon name="check" size={12} strokeWidth={2.6} />Clear impact</span>
              </div>
            </>)}
          </div>
          {loaded && (
            <div className="up-tiles">
              {tile('level', 'Level', LEVELS)}
              {tile('track', 'PM focus', TRACKS)}
              {tile('company', 'Company', COMPANIES)}
              <label className={'up-tile' + (picks.currency ? '' : ' empty')}>
                <span className="up-tile-k">Pay in</span>
                <span className="up-tile-v"><span>{CURRENCIES.find((c) => c.v === picks.currency)?.label ?? 'Choose'}</span><Icon name="chevd" size={16} /></span>
                <select value={picks.currency ?? ''} aria-label="Currency for pay" onChange={(e) => { const currency = (e.target.value || null) as 'INR' | 'USD' | null; setPicks({ ...picks, currency }); if (currency) setPrefs({ currency }) }}>
                  {!picks.currency && <option value="">Choose currency</option>}
                  {CURRENCIES.map((c) => <option key={c.v} value={c.v}>{c.label}</option>)}
                </select>
              </label>
            </div>
          )}
          {loaded && (
            <div className="up-extras">
              <WhyPicks why={why} auto={auto} picks={picks} />
              <button type="button" className="up-jd-btn" onClick={() => { track('job_description_toggled', { surface: 'score', open: !showJd }); setShowJd((s) => !s) }} aria-expanded={showJd}>
                <Icon name={showJd ? 'x' : 'plus'} size={14} strokeWidth={2.4} />{showJd ? 'Remove job description' : 'Add a job description'}<span className="up-opt">Optional</span>
              </button>
            </div>
          )}
          {loaded && showJd && <textarea className="textarea up-jd" placeholder="Paste the job description for a keyword match" value={jd} onChange={(e) => setJd(e.target.value)} aria-label="Job description" autoFocus />}
          {err && (
            <div className="callout err" role="alert">
              <Icon name="x" size={18} /> <span>{err}</span>
            </div>
          )}
          {loaded && (
            <div className="up-cta">
              <button className="btn lg up-go" onClick={run} disabled={phase !== 'idle'}>Review my resume</button>
              <p className="up-legal">By reviewing you agree to our <Link to="/terms">Terms</Link> and <Link to="/privacy">Privacy Policy</Link>.</p>
            </div>
          )}
          {!saved && !loaded && (
            <nav className="up-alt" aria-label="Other ways to start">
              <span className="up-alt-h">No resume file on hand?</span>
              <div className="up-alt-grid">
                <Link to="/writer" className="up-alt-a a-build"><span className="up-alt-ic"><NavIcon name="builder" size={22} weight="fill" /></span><span className="up-alt-t"><b>Build one from scratch {!ent.active && <em>Pro</em>}</b><small>ATS-safe PM templates</small></span><Icon name="arrow" size={16} className="up-alt-go" /></Link>
                <Link to="/learn" className="up-alt-a a-lib"><span className="up-alt-ic"><NavIcon name="library" size={22} weight="fill" /></span><span className="up-alt-t"><b>Browse the PM Library</b><small>Guided paths, free</small></span><Icon name="arrow" size={16} className="up-alt-go" /></Link>
              </div>
            </nav>
          )}
        </div>
        </div>
      ) : saved ? (
        <ScoreDashboard report={saved.report} scan={saved} api={api} signedIn={!!user} onFix={goWriter} fixLabel={ent.active ? 'Fix in the Writer' : 'Unlock the Writer'} onUpload={() => { setUploading(true); setErr('') }} />
      ) : null}
    </div>
  )
}
