import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link, useSearchParams } from 'react-router-dom'
import { buildLatex, buildPlainText, TEMPLATES, templateById } from '@latex'
import { scoreResume, type ResumeData } from '@scoring'
import { reviewBullet as reviewBulletV2 } from '@ats'
import { useApp } from '../state/app'
import { ApiError, type BuildOpts, type LatestScan, type StoredResume } from '../lib/types'
import { Icon } from '../components/Icon'
import { ResumePreview } from '../components/ResumePreview'
import { useFocusTrap } from '../lib/useFocusTrap'
import { SemiGauge } from '../components/SemiGauge'
import { AuthPrompt, LockCard } from '../components/Paywall'
import { download, guessPaper, slug, store, uid } from '../lib/util'
import { emptyResume, placeholderCount, sampleResume, withIds } from '../lib/resume'
import { useLatexCompile } from '../lib/useLatexCompile'
import { PdfView } from '../components/PdfView'
import '../styles/writer-latex.css'

const LatexEditor = lazy(() => import('../components/LatexEditor'))

/** Plain-language versions of the messages TeX prints most often. */
function plainError(m: string): string {
  if (/Undefined control sequence/i.test(m)) return 'Unknown command. Check the spelling, or that the package that defines it is loaded.'
  if (/Missing \$ inserted/i.test(m)) return 'A symbol like _ ^ or % needs a backslash in front of it, for example \\_ or \\%.'
  if (/Runaway argument|File ended while scanning/i.test(m)) return 'A { or } is missing somewhere above this line.'
  if (/Extra }|Too many }/i.test(m)) return 'There is one } too many.'
  if (/Environment .* undefined/i.test(m)) return 'Unknown environment name.'
  if (/\\begin\{.*\} on input line .* ended by/i.test(m)) return 'A \\begin and its \\end do not match.'
  return m
}

const FLAGS: Record<string, string> = { 'no-metric': 'claims a result, add the number', 'no-baseline-delta': 'add a starting point', 'missing-guardrail': 'add a guardrail', 'activity-only': 'activity, not outcome', 'no-verb': 'start with a verb', 'weak-verb': 'weak opener', 'too-long': 'too long', 'too-short': 'too short', 'first-person': 'drop I/we', passive: 'passive', buzzword: 'buzzword' }
const METRIC_CHIPS = ['[X%] lift', 'from [A] to [B]', 'for [N] users', 'in [N] weeks', 'saving $[X]']

const newResume = (data: ResumeData, title = 'My PM resume'): StoredResume => ({
  id: uid(),
  title,
  template: 'ledger',
  options: { paper: guessPaper(), fontSize: 11, accent: templateById('ledger').accentDefault, boldMetrics: false },
  data,
  updatedAt: new Date().toISOString(),
})

function Placeholders({ text }: { text: string }) {
  return <>{text.split(/(\[[^\]]+\])/g).map((p, i) => (/^\[.*\]$/.test(p) ? <span key={i} className="ph">{p}</span> : p))}</>
}

function BulletEditor({ value, role, level, onChange, onRemove, onMove, first, last }: { value: string; role: string; level: string; onChange: (v: string) => void; onRemove: () => void; onMove: (d: -1 | 1) => void; first: boolean; last: boolean }) {
  const { api, toast } = useApp()
  const [coach, setCoach] = useState(false)
  const [opts, setOpts] = useState<string[] | null>(null)
  const [busy, setBusy] = useState(false)
  const rev = useMemo(() => (value.trim().length > 3 ? reviewBulletV2(value, 'experience', role, 0, true) : null), [value, role])
  const ref = useRef<HTMLTextAreaElement>(null)
  useEffect(() => {
    const el = ref.current
    if (el) {
      el.style.height = 'auto'
      el.style.height = `${el.scrollHeight + 2}px`
    }
  }, [value])

  const rewrite = async () => {
    if (!api || value.trim().length < 8) return toast('Write a rough bullet first, then rewrite it.', 'err')
    setBusy(true)
    try {
      setOpts(await api.rewriteBullet(value, role, level))
    } catch (e) {
      if (e instanceof ApiError && e.code === 'ai_not_configured') {
        const { localRewrite } = await import('../lib/rewrite')
        setOpts(localRewrite(value, role, level))
        toast('AI rewrite isn’t enabled yet. Showing fill-in-the-blank scaffolds.')
      } else toast(e instanceof Error ? e.message : 'Rewrite failed', 'err')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="bullet-edit">
      <div className="row" style={{ alignItems: 'flex-start', flexWrap: 'nowrap' }}>
        <textarea ref={ref} className="textarea" rows={2} style={{ minHeight: 52 }} value={value} placeholder="Led X, which moved Y by Z% in N months" onChange={(e) => onChange(e.target.value)} aria-label="Bullet" />
        <div style={{ display: 'grid', gap: 4 }}>
          <button className="btn sm ghost" style={{ minHeight: 28, padding: '0 8px' }} onClick={() => onMove(-1)} disabled={first} aria-label="Move up"><Icon name="up" size={14} /></button>
          <button className="btn sm ghost" style={{ minHeight: 28, padding: '0 8px' }} onClick={() => onMove(1)} disabled={last} aria-label="Move down"><Icon name="down" size={14} /></button>
        </div>
      </div>
      <div className="meta">
        {rev && <span className={`meter l${rev.impact}`} title={`Impact ${rev.impact}/3`}><i /><i /><i /></span>}
        {rev?.flags.slice(0, 3).map((f) => <span key={f} className="chip warn">{FLAGS[f]}</span>)}
        <span style={{ flex: 1 }} />
        <button className="btn sm ghost" onClick={() => setCoach((c) => !c)} aria-expanded={coach}><Icon name="edit" size={14} /> Coach</button>
        <button className="btn sm ghost" onClick={onRemove} aria-label="Remove bullet"><Icon name="trash" size={14} /></button>
      </div>
      {coach && (
        <div className="coach">
          <b>Impact formula: Verb + what you owned + metric change + timeframe</b>
          <div className="row" style={{ gap: 6 }}>
            {METRIC_CHIPS.map((c) => (
              <button key={c} className="chip btnish" onClick={() => onChange(`${value.replace(/\s+$/, '')}${value.trim() ? ', ' : ''}${c}`)}>+ {c}</button>
            ))}
          </div>
          <div>
            <button className="btn sm" onClick={rewrite} disabled={busy}><Icon name="edit" size={14} /> {busy ? 'Working…' : 'Suggest rewrites'}</button>
            <span className="faint" style={{ fontSize: '0.8rem', marginLeft: 8 }}>Never invents numbers. Fill the highlighted [blanks] yourself.</span>
          </div>
          {opts && (
            <div style={{ display: 'grid', gap: 6 }}>
              {opts.map((o, i) => (
                <button key={i} className="opt" onClick={() => { onChange(o); setOpts(null) }}><Placeholders text={o} /></button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  )
}

function Bullets({ items, onChange, role, level }: { items: string[]; onChange: (b: string[]) => void; role: string; level: string }) {
  const move = (i: number, d: -1 | 1) => {
    const n = [...items]
    ;[n[i], n[i + d]] = [n[i + d], n[i]]
    onChange(n)
  }
  return (
    <div className="stack" style={{ gap: 10 }}>
      {items.map((b, i) => (
        <BulletEditor key={i} value={b} role={role} level={level} first={i === 0} last={i === items.length - 1} onChange={(v) => onChange(items.map((x, j) => (j === i ? v : x)))} onRemove={() => onChange(items.filter((_, j) => j !== i))} onMove={(d) => move(i, d)} />
      ))}
      <button className="btn sm ghost" onClick={() => onChange([...items, ''])}><Icon name="plus" size={14} /> Add bullet</button>
    </div>
  )
}

const F = ({ label, value, onChange, placeholder, type = 'text' }: { label: string; value: string; onChange: (v: string) => void; placeholder?: string; type?: string }) => (
  <div className="field"><label>{label}</label><input className="input" type={type} value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} /></div>
)

type Tab = 'contact' | 'summary' | 'experience' | 'projects' | 'education' | 'skills' | 'finish'
const TABS: { id: Tab; label: string }[] = [
  { id: 'contact', label: 'Contact' }, { id: 'summary', label: 'Summary' }, { id: 'experience', label: 'Experience' },
  { id: 'projects', label: 'Projects' }, { id: 'education', label: 'Education' }, { id: 'skills', label: 'Skills' },
]
const STYLE_OF: Record<string, string> = { ledger: 'Classic', ink: 'Classic', northstar: 'Classic', roadmap: 'Modern', launchpad: 'Modern', sprint: 'Compact' }

function TemplateModal({ open, onClose, data, current, onPick, stage }: { open: boolean; onClose: () => void; data: ResumeData; current: string; onPick: (id: string) => void; stage: string }) {
  const [filter, setFilter] = useState('All templates')
  useEffect(() => {
    if (!open) return
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [open, onClose])
  const trap = useFocusTrap<HTMLDivElement>(open)
  if (!open) return null
  const recommended = stage === 'apm' ? ['launchpad', 'ledger'] : stage === 'senior' ? ['northstar', 'sprint', 'ledger'] : ['roadmap', 'ledger']
  const shown = TEMPLATES.filter((t) => filter === 'All templates' || (filter === 'Recommended' ? recommended.includes(t.id) : STYLE_OF[t.id] === filter))
  const groups = ['All templates', 'Recommended', 'Classic', 'Modern', 'Compact']
  return (
    <div className="overlay" role="dialog" aria-modal="true" aria-label="Resume templates" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="card modal tmodal" ref={trap}>
        <div className="tmodal-head"><b>Resume templates</b><button className="x" style={{ position: 'static' }} onClick={onClose} aria-label="Close"><Icon name="x" size={16} /></button></div>
        <div className="tmodal-body">
          <div className="tmodal-nav">
            {groups.map((g, i) => (
              <button key={g} className={filter === g ? 'on' : ''} onClick={() => setFilter(g)}>{i === 2 && <i className="tm-sep">By style</i>}{g}</button>
            ))}
          </div>
          <div className="tmodal-grid" key={filter}>
            {shown.map((t, i) => (
              <div key={t.id} className={`tm-card ${current === t.id ? 'on' : ''}`} style={{ ['--i' as string]: i }}>
                <div className="tm-doc"><ResumePreview data={data} template={t.id} accent={t.accentDefault} paper="letter" fontSize={t.fontSize} showBreaks={false} /></div>
                <div className="tm-meta"><div><b>{t.name}</b><span>{t.bestFor}</span></div><button className={`btn sm ${current === t.id ? 'ghost' : ''}`} onClick={() => { onPick(t.id); onClose() }}>{current === t.id ? 'Selected' : 'Use'}</button></div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}

export default function Writer() {
  const { user, ent, api, openAuth, toast, prefs, ready } = useApp()
  const [params] = useSearchParams()
  const [list, setList] = useState<StoredResume[]>([])
  const [cur, setCur] = useState<StoredResume | null>(null)
  const [loaded, setLoaded] = useState(false)
  const [pages, setPages] = useState(1)
  const [fill, setFill] = useState(0)
  const [xray, setXray] = useState(false)
  const [mobileView, setMobileView] = useState(false)
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle')
  const [mode, setMode] = useState<'form' | 'latex'>(() => (store.get<string>('pr.writer.mode', 'form') === 'latex' ? 'latex' : 'form'))
  const [jump, setJump] = useState<{ line: number; n: number } | null>(null)
  const [printing, setPrinting] = useState(false)
  const [tab, setTab] = useState<Tab>('experience')
  const [tplOpen, setTplOpen] = useState(false)
  const [jd, setJd] = useState('')
  const [savedScan, setSavedScan] = useState<LatestScan | null>(null)
  const saveTimer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const level = prefs.stage === 'senior' ? 'senior' : prefs.stage === 'aspiring' ? 'apm' : 'pm'

  useEffect(() => {
    if (!api || !user || !ent.active) {
      setLoaded(true)
      return
    }
    api.getLatestScan().then(setSavedScan).catch(() => {})
    api.listResumes().then((rs) => {
      const imported = params.get('import') ? store.get<ResumeData | null>('pr.writer.import', null) : null
      if (imported) {
        const r = newResume(withIds(imported), 'Imported from score')
        store.set('pr.writer.import', null)
        setList([r, ...rs])
        setCur(r)
        toast('Imported your scored resume. Review each section, parsing isn’t perfect.')
      } else {
        setList(rs)
        setCur(rs[0] ?? null)
      }
      setLoaded(true)
    })
  }, [api, user, ent.active, params, toast])

  const patch = useCallback((fn: (r: StoredResume) => StoredResume) => {
    setCur((c) => {
      if (!c) return c
      const n = fn(c)
      return n
    })
  }, [])
  const data = (fn: (d: ResumeData) => void) => patch((r) => { const d = structuredClone(r.data); fn(d); return { ...r, data: d } })

  // Autosave (debounced): local first so offline edits never get lost, then the account.
  useEffect(() => {
    if (!cur || !api) return
    store.set(`pr.writer.draft.${cur.id}`, cur)
    clearTimeout(saveTimer.current)
    setSaveState('saving')
    saveTimer.current = setTimeout(() => {
      api.saveResume(cur).then(() => { setList((l) => [cur, ...l.filter((x) => x.id !== cur.id)]); setSaveState('saved') }).catch(() => setSaveState('error'))
    }, 900)
    return () => clearTimeout(saveTimer.current)
  }, [cur, api])

  const live = useMemo(() => {
    if (!cur) return null
    try {
      return scoreResume({ text: buildPlainText(cur.data), targetLevel: level === 'apm' ? 'apm' : level === 'senior' ? 'senior' : 'auto' })
    } catch {
      return null
    }
  }, [cur, level])

  const matchReport = useMemo(() => {
    if (!cur || jd.trim().length < 80) return null
    try {
      return scoreResume({ text: buildPlainText(cur.data), jobDescription: jd, targetLevel: level === 'apm' ? 'apm' : level === 'senior' ? 'senior' : 'auto' })
    } catch {
      return null
    }
  }, [cur, jd, level])

  // The LaTeX behind the form (or the person's own edits of it), compiled to a real PDF by the compiler service.
  const generated = useMemo(() => {
    if (!cur) return ''
    try { return buildLatex(cur.data, cur.template, { paper: cur.options.paper, fontSize: cur.options.fontSize, accent: cur.options.accent, boldMetrics: cur.options.boldMetrics }) } catch { return '' }
  }, [cur])
  const source = cur?.options.latex ?? generated
  const compiled = useLatexCompile(api, source, !!cur && !!user && ent.active)
  const effectiveMode: 'form' | 'latex' = compiled.unavailable ? 'form' : mode
  const setModeSaved = (m: 'form' | 'latex') => { setMode(m); store.set('pr.writer.mode', m) }

  if (!ready || !loaded) return <div className="page"><div className="skeleton" style={{ height: 420 }} /></div>
  if (!user) return <div className="page"><AuthPrompt title="Sign in to build your resume" body="The Writer turns your experience into a recruiter-ready, ATS-safe LaTeX resume." onSignIn={() => openAuth('Sign in to open the Resume Writer.')} /></div>
  if (!ent.active) {
    const s = sampleResume()
    return (
      <div className="page">
        <div className="page-head"><div><h1 style={{ fontSize: 'clamp(2rem,4.5vw,3.2rem)' }}>PM Resume Writer</h1><p>Six ATS-safe templates, a bullet coach and one-click LaTeX export.</p></div></div>
        <div className="stack">
          <LockCard title="The Writer is part of ProductRez Pro" body="Build your resume once, then tailor it to every job. Export clean LaTeX that parses perfectly in applicant tracking systems." compact />
          <div className="row" style={{ alignItems: 'flex-start', flexWrap: 'nowrap', overflowX: 'auto', paddingBottom: 12 }}>
            {TEMPLATES.map((t) => (
              <div key={t.id} style={{ flex: 'none', width: 190 }}>
                <div className="tpl-thumb"><ResumePreview data={s} template={t.id} accent={t.accentDefault} paper="letter" fontSize={t.fontSize} width={190} showBreaks={false} /></div>
                <b style={{ display: 'block', marginTop: 6 }}>{t.name}</b>
                <span className="faint" style={{ fontSize: '0.8rem' }}>{t.bestFor}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    )
  }

  if (!cur) {
    return (
      <div className="page">
        <div className="page-head"><div><h1 style={{ fontSize: 'clamp(2rem,4.5vw,3.2rem)' }}>PM Resume Writer</h1><p>Start fresh, or import the resume you just scored.</p></div></div>
        <div className="grid2">
          <div className="card stack"><h3>Start from a blank page</h3><p className="muted">We’ll scaffold the sections PM recruiters expect.</p><button className="btn" onClick={() => setCur(newResume(emptyResume()))}><Icon name="plus" size={18} /> New resume</button></div>
          {savedScan && (
            <div className="card stack" style={{ borderColor: 'var(--accent-line)' }}>
              <h3>Start from your saved resume</h3>
              <p className="muted" style={{ overflowWrap: 'anywhere' }}>{savedScan.fileName} · scored {savedScan.report.overall}/100. We turn what we parsed into an editable resume.</p>
              <button className="btn" onClick={() => { const r = newResume(withIds(savedScan.report.parsed as unknown as ResumeData), 'My resume'); setList((l) => [r, ...l]); setCur(r); toast('Loaded your saved resume. Review each section, parsing isn’t perfect.') }}>Use my saved resume</button>
            </div>
          )}
          <div className="card stack"><h3>See it with a sample</h3><p className="muted">Load a realistic Senior PM resume to explore templates.</p><button className="btn ghost" onClick={() => setCur(newResume(sampleResume(), 'Sample PM resume'))}><Icon name="eye" size={18} /> Load sample</button></div>
        </div>
      </div>
    )
  }

  const meta = templateById(cur.template)
  const setOpt = (o: Partial<BuildOpts>) => patch((r) => ({ ...r, options: { ...r.options, ...o } }))
  const ph = placeholderCount(cur.data)
  const guard = () => {
    if (ph > 0 && !window.confirm(`${ph} [placeholder] ${ph > 1 ? 'blanks are' : 'blank is'} still in your resume. Export anyway?`)) return false
    return true
  }
  const fname = slug(cur.data.basics.name || cur.title)

  const printPdf = () => {
    if (!guard()) return
    setPrinting(true)
    const done = () => { setPrinting(false); window.removeEventListener('afterprint', done) }
    window.addEventListener('afterprint', done)
    setTimeout(() => window.print(), 350)
  }
  // Download is always a PDF. With the compiler it is the real compiled file; without one, the browser's Save as PDF.
  const downloadPdf = () => {
    if (!guard()) return
    if (compiled.unavailable || compiled.status === 'idle') return printPdf()
    if (compiled.status === 'compiling') return toast('Still compiling. Try again in a second.')
    if (compiled.status === 'error' || !compiled.good?.pdf) return toast('Fix the LaTeX errors first, then download.', 'err')
    const url = URL.createObjectURL(new Blob([new Uint8Array(compiled.good.pdf)], { type: 'application/pdf' }))
    const a = document.createElement('a')
    a.href = url
    a.download = `${fname}-resume.pdf`
    document.body.appendChild(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 2000)
    toast('PDF downloaded')
  }

  const activeIdx = TABS.findIndex((t) => t.id === tab)
  const exportMenu = <button className="btn" onClick={downloadPdf} data-testid="export-btn"><Icon name="download" size={17} /> Download PDF</button>

  const setLatex = (v: string) => patch((r) => ({ ...r, options: { ...r.options, latex: v } }))
  const useFormVersion = () => patch((r) => { const o = { ...r.options }; delete o.latex; return { ...r, options: o } })
  const edited = cur.options.latex != null

  const showPdf = !xray && !compiled.unavailable && !!compiled.good?.pdf
  const pg = showPdf ? (compiled.good?.pages ?? 1) : pages
  const errs = compiled.last?.errors ?? []
  const compileBar = compiled.unavailable ? null : (
    <div className="compile-bar">
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <span className={`chip ${compiled.status === 'error' ? 'bad' : compiled.status === 'ok' ? 'good' : ''}`} role="status" aria-live="polite" data-testid="compile-status">
          {compiled.status === 'compiling' ? 'Compiling…' : compiled.status === 'ok' ? `${compiled.good?.pages ?? 1} page${(compiled.good?.pages ?? 1) > 1 ? 's' : ''} · compiled${compiled.last?.ms ? ` in ${(compiled.last.ms / 1000).toFixed(1)}s` : ''}` : compiled.status === 'error' ? `${errs.length} error${errs.length === 1 ? '' : 's'}` : 'Ready'}
        </span>
        <button className="btn sm ghost" onClick={() => void compiled.recompile()} disabled={compiled.status === 'compiling'}>Recompile</button>
      </div>
      {errs.length > 0 && (
        <ul className="compile-errors" data-testid="compile-errors">
          {errs.map((e, i) => (
            <li key={i}>
              <button onClick={() => e.line && setJump({ line: e.line, n: Date.now() })} disabled={!e.line || effectiveMode !== 'latex'}>
                <b>{e.line ? `Line ${e.line}` : 'Error'}</b> {plainError(e.message)}{e.context ? <code>{e.context}</code> : null}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
  const preview = (style?: React.CSSProperties) => showPdf
    ? <div className="paper-wrap pdf-wrap" style={style}><PdfView bytes={compiled.good!.pdf!} /></div>
    : <div className="paper-wrap" style={style}><ResumePreview data={cur.data} template={cur.template} accent={cur.options.accent} paper={cur.options.paper} fontSize={cur.options.fontSize} boldMetrics={cur.options.boldMetrics} xray={xray} onPages={(n, f) => { setPages(n); setFill(f) }} /></div>
  const pageChip = (title?: string) => (
    <span className={`chip fillchip ${pg > 1 ? 'bad' : 'good'}`} title={title}>
      {!showPdf && <span className="fill"><i style={{ width: `${Math.round(fill * 100)}%` }} /></span>}
      {pg > 1 ? `${pg} pages · trim to 1` : showPdf ? '1 page' : `1 page · ${Math.round(fill * 100)}% full`}
    </span>
  )

  const sectionBody = () => {
    switch (tab) {
      case 'contact':
        return (
          <div className="wcard"><h3 className="wh">Contact</h3><p className="muted wsub">Plain text only: ATS systems read this block first.</p>
            <div className="grid2">
              <F label="Full name" value={cur.data.basics.name} onChange={(v) => data((d) => (d.basics.name = v))} />
              <F label="Headline" value={cur.data.basics.headline} placeholder="Senior Product Manager · Payments" onChange={(v) => data((d) => (d.basics.headline = v))} />
              <F label="Email" type="email" value={cur.data.basics.email} onChange={(v) => data((d) => (d.basics.email = v))} />
              <F label="Phone" value={cur.data.basics.phone} onChange={(v) => data((d) => (d.basics.phone = v))} />
              <F label="Location" value={cur.data.basics.location} placeholder="Bengaluru, India" onChange={(v) => data((d) => (d.basics.location = v))} />
              <F label="LinkedIn" value={cur.data.basics.linkedin} placeholder="linkedin.com/in/you" onChange={(v) => data((d) => (d.basics.linkedin = v))} />
              <F label="Portfolio / website" value={cur.data.basics.website} onChange={(v) => data((d) => (d.basics.website = v))} />
            </div>
          </div>
        )
      case 'summary':
        return (
          <div className="wcard"><h3 className="wh">Summary</h3><p className="muted wsub">Optional. Two lines: who you are, your best proof point, what you want next.</p>
            <textarea className="textarea" rows={5} value={cur.data.summary} placeholder="PM with N years in [domain]. Best proof point. What you want next." onChange={(e) => data((d) => (d.summary = e.target.value))} />
          </div>
        )
      case 'experience':
        return (
          <div className="stack">
            {cur.data.experience.map((x, xi) => (
              <div className="wcard" key={x.id}>
                <div className="row" style={{ justifyContent: 'space-between' }}><h3 className="wh">{x.company || x.title || `Role ${xi + 1}`}</h3><div className="row" style={{ gap: 6 }}><button className="btn sm ghost" disabled={xi === 0} onClick={() => data((d) => { const e = d.experience; [e[xi - 1], e[xi]] = [e[xi], e[xi - 1]] })} aria-label="Move role up"><Icon name="up" size={14} /></button><button className="btn sm ghost" onClick={() => data((d) => d.experience.splice(xi, 1))} aria-label="Remove role"><Icon name="trash" size={14} /></button></div></div>
                <div className="grid2" style={{ marginTop: 10 }}>
                  <F label="Company" value={x.company} onChange={(v) => data((d) => (d.experience[xi].company = v))} />
                  <F label="Title" value={x.title} onChange={(v) => data((d) => (d.experience[xi].title = v))} />
                  <F label="Start" value={x.start} placeholder="Jan 2021" onChange={(v) => data((d) => (d.experience[xi].start = v))} />
                  <F label="End" value={x.end} placeholder="Present" onChange={(v) => data((d) => (d.experience[xi].end = v))} />
                  <F label="Location" value={x.location} onChange={(v) => data((d) => (d.experience[xi].location = v))} />
                </div>
                <div style={{ marginTop: 14 }}><Bullets items={x.bullets} role={x.title} level={level} onChange={(b) => data((d) => (d.experience[xi].bullets = b))} /></div>
              </div>
            ))}
            <button className="btn ghost" style={{ justifySelf: 'start' }} onClick={() => data((d) => d.experience.push({ id: uid(), company: '', title: '', location: '', start: '', end: '', bullets: ['', '', ''] }))}><Icon name="plus" size={16} /> Add role</button>
          </div>
        )
      case 'projects':
        return (
          <div className="stack">
            {cur.data.projects.length === 0 && <div className="wcard soft"><b>Great for APMs and career switchers.</b><p className="muted" style={{ marginTop: 4 }}>Shipped side projects and case studies are your proof of product sense.</p></div>}
            {cur.data.projects.map((p, pi) => (
              <div className="wcard" key={p.id}>
                <div className="row" style={{ justifyContent: 'space-between' }}><h3 className="wh">{p.name || `Project ${pi + 1}`}</h3><button className="btn sm ghost" onClick={() => data((d) => d.projects.splice(pi, 1))} aria-label="Remove project"><Icon name="trash" size={14} /></button></div>
                <div className="grid2" style={{ marginTop: 10 }}>
                  <F label="Project" value={p.name} onChange={(v) => data((d) => (d.projects[pi].name = v))} />
                  <F label="Tag" value={p.tag} placeholder="Side project, 2025" onChange={(v) => data((d) => (d.projects[pi].tag = v))} />
                  <F label="Link" value={p.link} onChange={(v) => data((d) => (d.projects[pi].link = v))} />
                </div>
                <div style={{ marginTop: 14 }}><Bullets items={p.bullets} role={p.name} level={level} onChange={(b) => data((d) => (d.projects[pi].bullets = b))} /></div>
              </div>
            ))}
            <button className="btn ghost" style={{ justifySelf: 'start' }} onClick={() => data((d) => d.projects.push({ id: uid(), name: '', tag: '', link: '', bullets: ['', ''] }))}><Icon name="plus" size={16} /> Add project</button>
          </div>
        )
      case 'education':
        return (
          <div className="stack">
            {cur.data.education.map((e, ei) => (
              <div className="wcard" key={e.id}>
                <div className="row" style={{ justifyContent: 'space-between' }}><h3 className="wh">{e.school || `Education ${ei + 1}`}</h3><button className="btn sm ghost" onClick={() => data((d) => d.education.splice(ei, 1))} aria-label="Remove education"><Icon name="trash" size={14} /></button></div>
                <div className="grid2" style={{ marginTop: 10 }}>
                  <F label="School" value={e.school} onChange={(v) => data((d) => (d.education[ei].school = v))} />
                  <F label="Degree" value={e.degree} onChange={(v) => data((d) => (d.education[ei].degree = v))} />
                  <F label="Start" value={e.start} onChange={(v) => data((d) => (d.education[ei].start = v))} />
                  <F label="End" value={e.end} onChange={(v) => data((d) => (d.education[ei].end = v))} />
                </div>
              </div>
            ))}
            <button className="btn ghost" style={{ justifySelf: 'start' }} onClick={() => data((d) => d.education.push({ id: uid(), school: '', degree: '', location: '', start: '', end: '', details: '' }))}><Icon name="plus" size={16} /> Add education</button>
          </div>
        )
      case 'skills':
        return (
          <div className="wcard"><h3 className="wh">Skills</h3><p className="muted wsub">Group by theme. Comma-separate the items.</p>
            <div className="stack" style={{ gap: 12 }}>
              {cur.data.skills.map((sk, si) => (
                <div className="grid2" key={sk.id}>
                  <F label="Group" value={sk.label} onChange={(v) => data((d) => (d.skills[si].label = v))} />
                  <F label="Items" value={sk.items} onChange={(v) => data((d) => (d.skills[si].items = v))} />
                </div>
              ))}
              <button className="btn ghost" style={{ justifySelf: 'start' }} onClick={() => data((d) => d.skills.push({ id: uid(), label: '', items: '' }))}><Icon name="plus" size={16} /> Add group</button>
            </div>
          </div>
        )
      default:
        return null
    }
  }

  const score = matchReport ?? live
  return (
    <div className="page" style={{ maxWidth: 1440 }}>
      <div className="writer-bar">
        <input className="input" style={{ maxWidth: 250, borderRadius: 999 }} value={cur.title} onChange={(e) => patch((r) => ({ ...r, title: e.target.value }))} aria-label="Resume name" />
        {list.length > 1 && (
          <select className="select" style={{ maxWidth: 200, borderRadius: 999 }} value={cur.id} onChange={(e) => setCur(list.find((x) => x.id === e.target.value) ?? cur)} aria-label="Switch resume">
            {list.map((r) => <option key={r.id} value={r.id}>{r.title}</option>)}
          </select>
        )}
        <button className="btn sm ghost" aria-label="New resume" onClick={() => { const r = newResume(emptyResume(), 'New resume'); setList((l) => [r, ...l]); setCur(r) }}><Icon name="plus" size={14} /> <span className="bl">New</span></button>
        <button className="btn sm ghost" aria-label="Duplicate resume" onClick={() => { const r = { ...structuredClone(cur), id: uid(), title: `${cur.title} (copy)` }; setList((l) => [r, ...l]); setCur(r) }}><Icon name="copy" size={14} /> <span className="bl">Duplicate</span></button>
        <button className="btn sm ghost" onClick={() => { if (!window.confirm('Delete this resume?')) return; api?.deleteResume(cur.id); const rest = list.filter((x) => x.id !== cur.id); setList(rest); setCur(rest[0] ?? null) }} aria-label="Delete resume"><Icon name="trash" size={14} /></button>
        <span style={{ flex: 1 }} />
        {!compiled.unavailable && (
          <div className="seg" role="group" aria-label="Edit as" data-testid="mode-switch">
            <button aria-pressed={effectiveMode === 'form'} onClick={() => setModeSaved('form')}>Form</button>
            <button aria-pressed={effectiveMode === 'latex'} onClick={() => setModeSaved('latex')}>LaTeX</button>
          </div>
        )}
        {saveState !== 'idle' && (
          <span className={`save-ind ${saveState}`} role="status" aria-live="polite">
            {saveState === 'saving' ? 'Saving…' : saveState === 'saved' ? '✓ Saved' : 'Not saved: check your connection. Your draft is kept on this device.'}
          </span>
        )}
        {live && <div className="live-score" title="Live PM-resume score of your current draft"><b>{live.overall}</b><span className="mono faint">live score</span></div>}
        {exportMenu}
      </div>

      {effectiveMode === 'form' && edited && (
        <div className="callout" style={{ marginBottom: 12 }}>
          <span>This resume uses LaTeX you edited by hand, so the form no longer changes the PDF.</span>
          <button className="link-btn" onClick={useFormVersion}>Use the form version</button>
        </div>
      )}
      {effectiveMode === 'form' && <div className="wtabs" role="tablist" aria-label="Resume sections">
        <div className="wtabs-in" style={{ ['--ix' as string]: Math.max(activeIdx, 0) }}>
          <i className="wtab-ind" style={{ opacity: tab === 'finish' ? 0 : 1 }} />
          {TABS.map((t) => <button key={t.id} role="tab" aria-selected={tab === t.id} className="wtab" onClick={() => setTab(t.id)}>{t.label}</button>)}
        </div>
        <button role="tab" aria-selected={tab === 'finish'} className={`btn ${tab === 'finish' ? '' : 'ghost'} wfinish`} onClick={() => setTab('finish')}>Finish up &amp; preview <Icon name="arrow" size={15} /></button>
      </div>}

      {tab !== 'finish' || effectiveMode === 'latex' ? (
        <div className={`writer ${mobileView ? 'show-preview' : ''}`}>
          <div className="edit-col" key={effectiveMode === 'latex' ? 'latex' : tab} style={{ animation: 'tabIn .45s var(--ease) both' }}>
            {effectiveMode === 'latex' ? (
              <div className="latex-panel">
                <div className="latex-head">
                  <b>LaTeX</b><span className="faint">The PDF updates when you pause typing.</span>
                  <span style={{ flex: 1 }} />
                  {edited && <button className="btn sm ghost" onClick={useFormVersion}>Use the form version</button>}
                </div>
                <Suspense fallback={<div className="skeleton" style={{ height: 420 }} />}>
                  <LatexEditor value={source} onChange={setLatex} errors={errs} jumpTo={jump} />
                </Suspense>
              </div>
            ) : sectionBody()}
          </div>
          <div className="preview-col">
            <div className="row" style={{ marginBottom: 8, justifyContent: 'space-between' }}>
              {showPdf ? <span /> : pageChip('How full the last page is')}
              <span className="row" style={{ gap: 6 }}>{effectiveMode === 'form' && <button className="chip btnish" onClick={() => setTplOpen(true)}><Icon name="layout" size={12} /> {meta.name}</button>}{effectiveMode === 'form' && <button className={`chip btnish ${xray ? 'on' : ''}`} onClick={() => setXray((x) => !x)} aria-pressed={xray}><Icon name="scan" size={12} /> X-ray</button>}</span>
            </div>
            {compileBar}
            {xray && <p className="xr-legend"><i className="lg0" /> activity only <i className="lg1" /> needs a number <i className="lg3" /> strong</p>}
            {preview()}
          </div>
        </div>
      ) : (
        <div className="finish" style={{ animation: 'tabIn .45s var(--ease) both' }}>
          <div>
            <div className="ftool">
              <button className="tag on" onClick={() => setTplOpen(true)}><Icon name="layout" size={13} /> Template · {meta.name}</button>
              <div className="seg" role="group" aria-label="Paper"><button aria-pressed={cur.options.paper === 'letter'} onClick={() => setOpt({ paper: 'letter' })}>US Letter</button><button aria-pressed={cur.options.paper === 'a4'} onClick={() => setOpt({ paper: 'a4' })}>A4</button></div>
              <div className="seg" role="group" aria-label="Font size"><button aria-pressed={cur.options.fontSize === 10} onClick={() => setOpt({ fontSize: 10 })}>10pt</button><button aria-pressed={cur.options.fontSize === 11} onClick={() => setOpt({ fontSize: 11 })}>11pt</button></div>
              {meta.accentChoices.length > 1 && <div className="row" style={{ gap: 8 }} role="group" aria-label="Accent colour">{meta.accentChoices.map((c) => <button key={c} className="swatch" style={{ background: `#${c}` }} aria-label={`Accent #${c}`} aria-pressed={cur.options.accent === c} onClick={() => setOpt({ accent: c })} />)}</div>}
              <label className="row" style={{ gap: 8, fontSize: '0.84rem', color: 'var(--text-2)' }}><button type="button" className={`tog2 ${cur.options.boldMetrics ? 'on' : ''}`} aria-pressed={cur.options.boldMetrics} onClick={() => setOpt({ boldMetrics: !cur.options.boldMetrics })} aria-label="Bold metrics" />Bold metrics</label>
              <span style={{ flex: 1 }} />
              <button className={`tag ${xray ? 'on' : ''}`} onClick={() => setXray((x) => !x)} aria-pressed={xray}><Icon name="scan" size={13} /> X-ray</button>
              {!showPdf && pageChip()}
            </div>
            {xray && <p className="xr-legend"><i className="lg0" /> activity only <i className="lg1" /> needs a number <i className="lg3" /> strong</p>}
            {compileBar}
            {preview({ marginTop: 10 })}
          </div>
          <div className="fside">
            <div className="wcard" style={{ textAlign: 'center' }}>
              <SemiGauge value={score?.overall ?? 0} size={230} />
              <p className="faint" style={{ fontSize: '0.78rem', marginTop: 6 }}>{matchReport ? 'Scored against the job description below' : 'Live score of this draft'}</p>
              <Link to="/score" className="btn ghost block" style={{ marginTop: 12 }}>Run the full review</Link>
            </div>
            <div className="wcard">
              <div className="tag" style={{ border: 0, padding: 0, height: 'auto', marginBottom: 10, display: 'flex' }}>Fix backlog</div>
              {(score?.findings ?? []).slice(0, 4).map((f) => (<div key={f.id} className="row" style={{ alignItems: 'flex-start', flexWrap: 'nowrap', marginBottom: 8, fontSize: '0.86rem' }}><span className={`chip ${f.priority.toLowerCase()}`}>{f.priority}</span><span>{f.title}</span></div>))}
              {(score?.findings.length ?? 0) === 0 && <span className="muted" style={{ fontSize: '0.88rem' }}>Looking sharp. Nothing to fix.</span>}
            </div>
            <div className="wcard">
              <div className="tag" style={{ border: 0, padding: 0, height: 'auto', marginBottom: 8, display: 'flex' }}>Keyword targeting</div>
              <textarea className="textarea" rows={4} value={jd} onChange={(e) => setJd(e.target.value)} placeholder="Paste a job description to see which keywords your resume is missing…" aria-label="Job description" />
              {matchReport?.keywordMatch && (
                <div style={{ marginTop: 10 }}>
                  <div className="row" style={{ justifyContent: 'space-between', fontSize: '0.86rem' }}><b>{matchReport.keywordMatch.percent}% match</b><span className="faint">{matchReport.keywordMatch.matched.length} of {matchReport.keywordMatch.matched.length + matchReport.keywordMatch.missing.length}</span></div>
                  <div className="bar" style={{ margin: '6px 0 10px' }}><i style={{ width: `${matchReport.keywordMatch.percent}%`, background: 'var(--accent)' }} /></div>
                  <div className="kw">{matchReport.keywordMatch.missing.slice(0, 10).map((k) => <span key={k} className="chip warn">{k}</span>)}</div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {(tab !== 'finish' || effectiveMode === 'latex') && (
        <button className="btn lg" style={{ position: 'fixed', right: 16, bottom: 'calc(5.2rem + var(--safe-b))', zIndex: 25 }} id="mobile-toggle" aria-label={mobileView ? 'Back to editing' : 'Preview resume'} onClick={() => setMobileView((v) => !v)}>
          <Icon name={mobileView ? 'edit' : 'eye'} size={18} /> <span className="bl-fab">{mobileView ? 'Edit' : 'Preview'}</span>
        </button>
      )}
      <style>{`#mobile-toggle{display:none}@media(max-width:900px){#mobile-toggle{display:inline-flex}}`}</style>
      <TemplateModal open={tplOpen} onClose={() => setTplOpen(false)} data={cur.data} current={cur.template} stage={level} onPick={(id) => patch((r) => ({ ...r, template: id, options: { ...r.options, accent: templateById(id).accentDefault, fontSize: templateById(id).fontSize } }))} />
      {printing && createPortal(
        <div id="print-root">
          <style>{`@page{size:${cur.options.paper === 'a4' ? 'A4' : 'letter'};margin:0}`}</style>
          <ResumePreview data={cur.data} template={cur.template} accent={cur.options.accent} paper={cur.options.paper} fontSize={cur.options.fontSize} boldMetrics={cur.options.boldMetrics} fit={false} showBreaks={false} width={cur.options.paper === 'a4' ? 794 : 816} />
        </div>,
        document.body,
      )}
    </div>
  )
}
