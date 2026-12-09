import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { buildLatex, buildPlainText, TEMPLATES, templateById } from '@latex'
import type { ResumeData } from '@scoring'
import { reviewBullet as reviewBulletV2, scoreResume } from '@ats'
import { useApp } from '../state/app'
import { ApiError, type BuildOpts, type LatestScan, type StoredResume } from '../lib/types'
import { scanTarget } from '../lib/g/analyze'
import { Icon } from '../components/Icon'
import { ResumePreview } from '../components/ResumePreview'
import { useFocusTrap } from '../lib/useFocusTrap'
import { SemiGauge } from '../components/SemiGauge'
import { AuthPrompt, LockCard } from '../components/Paywall'
import { guessPaper, marketForCurrency, slug, store, uid } from '../lib/util'
import { emptyResume, hasContent, sampleResume, withIds } from '../lib/resume'
import { useLatexCompile } from '../lib/useLatexCompile'
import { createSaver, type Saver } from '../lib/autosave'
import { autoTitle, displayTitle } from '../lib/resumeTitle'
import { PdfView } from '../components/PdfView'
import { Fabricator } from '../components/writer/Fabricator'
import { MissionControl } from '../components/writer/MissionControl'
import { StartScreen, type StartKind } from '../components/writer/StartScreen'
import { FileMenu } from '../components/writer/FileMenu'
import { ordered, recommendedFor } from '../components/writer/TemplateGallery'
import '../styles/writer-start.css'
import { track } from '../lib/analytics'
import { PageLoader, Loader } from '../components/Loader'
import { AiField } from '../components/writer/AiField'
import { fillForScore, placeholderSpots } from '../lib/placeholders'
import { summaryContext } from '../lib/summaryContext'

const FLAGS: Record<string, string> = { 'no-metric': 'claims a result, add the number', 'no-baseline-delta': 'add a starting point', 'missing-guardrail': 'add a guardrail', 'activity-only': 'activity, not outcome', 'no-verb': 'start with a verb', 'weak-verb': 'weak opener', 'too-long': 'too long', 'too-short': 'too short', 'first-person': 'drop I/we', passive: 'passive', buzzword: 'buzzword' }

/** A new resume. The title stays empty, so it reads "Your Name – Resume" until the person types their own. */
const newResume = (data: ResumeData, template = 'ledger'): StoredResume => ({
  id: uid(),
  title: '',
  template,
  options: { paper: guessPaper(), fontSize: templateById(template).fontSize, accent: templateById(template).accentDefault, boldMetrics: false },
  data,
  updatedAt: new Date().toISOString(),
})

function BulletEditor({ value, role, level, onChange, onRemove, onMove, first, last }: { value: string; role: string; level: string; onChange: (v: string) => void; onRemove: () => void; onMove: (d: -1 | 1) => void; first: boolean; last: boolean }) {
  const { api } = useApp()
  // Scored as it will read once its [blanks] hold real numbers, so a rewrite with [X%] shows its real strength.
  const rev = useMemo(() => (value.trim().length > 3 ? reviewBulletV2(fillForScore(value), 'experience', role, 0, true) : null), [value, role])
  const request = async () => {
    if (!api) throw new Error('Rewrite failed. Try again.')
    try {
      return await api.rewriteBullet(value, role, level)
    } catch (e) {
      if (e instanceof ApiError && e.code === 'ai_not_configured') {
        const { localRewrite } = await import('../lib/rewrite')
        return localRewrite(value, role, level)[0]
      }
      throw e
    }
  }
  return (
    <AiField
      field="bullet"
      label="Bullet"
      value={value}
      onChange={onChange}
      request={request}
      minLength={8}
      side={
        <div style={{ display: 'grid', gap: 4 }}>
          <button className="btn sm ghost" style={{ minHeight: 28, padding: '0 8px' }} onClick={() => onMove(-1)} disabled={first} aria-label="Move up"><Icon name="up" size={14} /></button>
          <button className="btn sm ghost" style={{ minHeight: 28, padding: '0 8px' }} onClick={() => onMove(1)} disabled={last} aria-label="Move down"><Icon name="down" size={14} /></button>
        </div>
      }
      meta={<>
        {rev && <span className={`meter l${rev.impact}`} title={`Impact ${rev.impact}/3`}><i /><i /><i /></span>}
        {rev?.flags.slice(0, 3).map((f) => <span key={f} className="chip warn">{FLAGS[f]}</span>)}
      </>}
      extra={<button className="btn sm ghost" onClick={onRemove} aria-label="Remove bullet"><Icon name="trash" size={14} /></button>}
    />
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

type Tab = 'contact' | 'summary' | 'experience' | 'projects' | 'education' | 'skills' | 'certifications' | 'achievements' | 'finish'
const STD_EXTRA = /^(certifications|achievements)$/i
const IS_MAC = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.userAgent)

const TABS: { id: Tab; label: string }[] = [
  { id: 'contact', label: 'Contact' }, { id: 'summary', label: 'Summary' }, { id: 'experience', label: 'Experience' },
  { id: 'projects', label: 'Projects' }, { id: 'education', label: 'Education' }, { id: 'skills', label: 'Skills' },
  { id: 'certifications', label: 'Certifications' }, { id: 'achievements', label: 'Achievements' },
]

/** One line per entry, with add and remove: Certifications, Achievements and any other extra section a resume brings. */
function LineList({ items, onChange, placeholder, addLabel, multiline }: { items: string[]; onChange: (v: string[]) => void; placeholder: string; addLabel: string; multiline?: boolean }) {
  const rows = items.length ? items : ['']
  return (
    <div className="stack" style={{ gap: 8 }}>
      {rows.map((it, i) => (
        <div className="row" key={i} style={{ flexWrap: 'nowrap', alignItems: 'flex-start', gap: 6 }}>
          {multiline
            ? <textarea className="textarea" rows={2} style={{ minHeight: 52 }} value={it} placeholder={i === 0 ? placeholder : undefined} aria-label={`${addLabel.replace(/^Add /, '')} ${i + 1}`} onChange={(e) => onChange(rows.map((x, j) => (j === i ? e.target.value : x)))} />
            : <input className="input" value={it} placeholder={i === 0 ? placeholder : undefined} aria-label={`${addLabel.replace(/^Add /, '')} ${i + 1}`} onChange={(e) => onChange(rows.map((x, j) => (j === i ? e.target.value : x)))} />}
          <button className="btn sm ghost" style={{ minHeight: 38 }} onClick={() => onChange(rows.filter((_, j) => j !== i))} aria-label={`Remove ${addLabel.replace(/^Add /, '').toLowerCase()} ${i + 1}`} disabled={rows.length === 1 && !rows[0]}><Icon name="trash" size={14} /></button>
        </div>
      ))}
      <button className="btn ghost" style={{ justifySelf: 'start' }} onClick={() => onChange([...rows, ''])}><Icon name="plus" size={16} /> {addLabel}</button>
    </div>
  )
}
const STYLE_OF: Record<string, string> = { ledger: 'Classic', ink: 'Classic', northstar: 'Classic', signature: 'Classic', roadmap: 'Modern', launchpad: 'Modern', sprint: 'Compact' }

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
  const recommended = recommendedFor(stage)
  const shown = ordered(recommendedFor(stage)).filter((t) => filter === 'All templates' || (filter === 'Recommended' ? recommended.includes(t.id) : STYLE_OF[t.id] === filter))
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
                <div className="tm-doc"><img src={`/templates/${t.id}.png`} alt={`${t.name} template`} loading="lazy" draggable={false} style={{ width: '100%', display: 'block' }} /></div>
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
  // Loaded for this exact person and plan. A refresh briefly has the account before its Pro status;
  // without the key, that moment counted as "loaded with no resumes" and flashed the template picker.
  const loadKey = `${user?.id ?? ''}:${ent.active}`
  const [loadedKey, setLoadedKey] = useState<string | null>(null)
  const loaded = ready && loadedKey === loadKey
  const lastTab = useRef<Tab>('experience')
  const [mobileView, setMobileView] = useState(false)
  // Phones get their own flow: a preview dock while editing, and the PDF screen (the finish tab) as the place every compile plays.
  const [isPhone, setIsPhone] = useState(() => typeof matchMedia === 'function' && matchMedia('(max-width: 640px)').matches)
  useEffect(() => {
    if (typeof matchMedia !== 'function') return
    const mq = matchMedia('(max-width: 640px)'), h = () => setIsPhone(mq.matches)
    mq.addEventListener('change', h)
    return () => mq.removeEventListener('change', h)
  }, [])
  const [designOpen, setDesignOpen] = useState(false)
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle')
  const [pdfBusy, setPdfBusy] = useState(false)
  const [printing, setPrinting] = useState(false)
  const [tab, setTab] = useState<Tab>('experience')
  // Opening the preview adds a history entry, so the phone's Back gesture (or the browser's Back) returns to editing.
  const loc = useLocation()
  const nav = useNavigate()
  const inPreview = !!(loc.state as { pv?: boolean } | null)?.pv
  const tabNow = useRef(tab)
  tabNow.current = tab
  useEffect(() => { if (tab !== 'finish') setDesignOpen(false) }, [tab])
  useEffect(() => { if (inPreview !== (tabNow.current === 'finish')) setTab(inPreview ? 'finish' : lastTab.current) }, [inPreview, loc.key])
  const [tplOpen, setTplOpen] = useState(false)
  const [starting, setStarting] = useState(false)
  const [titleDraft, setTitleDraft] = useState<string | null>(null)
  const titleRef = useRef<HTMLInputElement>(null)
  const [savedScan, setSavedScan] = useState<LatestScan | null>(null)
  const level = prefs.stage

  useEffect(() => {
    if (!ready) return
    if (!api || !user || !ent.active) {
      setLoadedKey(loadKey)
      return
    }
    api.getLatestScan().then(setSavedScan).catch(() => {})
    api.listResumes().then((rs) => {
      const imported = params.get('import') ? store.get<ResumeData | null>('pr.writer.import', null) : null
      if (imported) {
        const r = newResume(withIds(imported), recommendedFor(prefs.stage)[0])
        store.set('pr.writer.import', null)
        setList([r, ...rs])
        setCur(r)
        toast('Imported your scored resume. Review each section, parsing isn’t perfect.')
      } else {
        setList(rs)
        pristine.current = rs[0] ?? null
        setCur(rs[0] ?? null)
      }
      setLoadedKey(loadKey)
    })
  }, [api, user, ent.active, params, toast, ready, loadKey])

  const patch = useCallback((fn: (r: StoredResume) => StoredResume) => {
    setCur((c) => {
      if (!c) return c
      const n = fn(c)
      return n
    })
  }, [])
  const data = (fn: (d: ResumeData) => void) => patch((r) => { const d = structuredClone(r.data); fn(d); return { ...r, data: d } })
  // Certifications and Achievements live in the resume's extra sections, matched by title.
  const extra = (title: string) => cur?.data.extras.find((x) => x.title.toLowerCase() === title.toLowerCase())?.items ?? []
  const setExtra = (title: string, items: string[]) => data((d) => {
    let g = d.extras.find((x) => x.title.toLowerCase() === title.toLowerCase())
    if (!g) {
      g = { id: uid(), title, items: [] }
      // Certifications print before Achievements, both before other extra sections
      const at = title === 'Certifications' ? 0 : d.extras.findIndex((x) => !STD_EXTRA.test(x.title))
      d.extras.splice(at < 0 ? d.extras.length : at, 0, g)
    }
    g.items = items
  })

  // Autosave (see lib/autosave): every change is kept on this device at once; the account copy is sent when the person
  // pauses, at most every 20 seconds while they keep typing, and right away when the tab is hidden or the resume changes.
  // Unchanged content (a tap, a focus) is never sent. One saver per open resume, so switching never mixes two documents.
  const pristine = useRef<StoredResume | null>(null) // a resume just opened from the account: already saved there
  const saver = useRef<Saver<StoredResume> | null>(null)
  const curId = cur?.id ?? null
  useEffect(() => {
    if (!api || !curId) return
    const s = createSaver<StoredResume>({
      save: (r) => api.saveResume(r).then(() => setList((l) => [r, ...l.filter((x) => x.id !== r.id)])),
      key: (r) => JSON.stringify([r.title, r.template, r.options, r.data]),
      onStatus: setSaveState,
    })
    s.reset(pristine.current?.id === curId ? pristine.current : null)
    saver.current = s
    const away = () => { if (document.visibilityState === 'hidden') void s.flush() }
    const bye = () => void s.flush()
    document.addEventListener('visibilitychange', away)
    window.addEventListener('pagehide', bye)
    return () => {
      document.removeEventListener('visibilitychange', away)
      window.removeEventListener('pagehide', bye)
      void s.flush()
      s.dispose()
      if (saver.current === s) saver.current = null
    }
  }, [api, curId])
  useEffect(() => {
    if (!cur) return
    store.set(`pr.writer.draft.${cur.id}`, cur)
    saver.current?.change(cur)
  }, [cur])

  // A blank resume has nothing to show: no score, no compile, no preview until something is typed.
  const blank = !!cur && !hasContent(cur.data)
  // Scored by the same engine and against the same target as the person's last resume check (level, PM focus, company type
  // and market), so the number here matches the Score page. Without a check, the level and currency they chose at setup.
  const target = useMemo(
    () => (savedScan ? scanTarget(savedScan) : { targetLevel: level === 'apm' ? 'apm' as const : level === 'senior' ? 'senior' as const : 'auto' as const, market: prefs.currency ? marketForCurrency(prefs.currency) : undefined }),
    [savedScan, level, prefs.currency],
  )
  const live = useMemo(() => {
    if (!cur || !hasContent(cur.data)) return null
    try {
      return scoreResume({ text: buildPlainText(cur.data), ...target })
    } catch {
      return null
    }
  }, [cur, target])

  // The real PDF is the preview, so what is on screen is exactly what gets downloaded. It compiles when the resume opens, on a design
  // change, and when the person asks (Compile, Ctrl/Cmd+Enter). Typing never waits on a compile, and opening the preview shows
  // the last compiled version with the Compile button beside it.
  const generated = useMemo(() => {
    if (!cur) return ''
    try { return buildLatex(cur.data, cur.template, { paper: cur.options.paper, fontSize: cur.options.fontSize, accent: cur.options.accent, boldMetrics: cur.options.boldMetrics }) } catch { return '' }
  }, [cur])
  // A resume that opened blank never compiles by itself: its first PDF is built when the person presses Compile (with the
  // Fabricator), not from the first letter they type. One that opened with content compiles once on open, as before.
  const openedBlank = useRef<{ id: string | null; blank: boolean }>({ id: null, blank: false })
  if (cur && openedBlank.current.id !== cur.id) openedBlank.current = { id: cur.id, blank: !hasContent(cur.data) }
  const startsBlank = !!cur && openedBlank.current.id === cur.id && openedBlank.current.blank
  // [blanks] left by an AI rewrite hold numbers only the person knows: nothing compiles or downloads until they are filled.
  const phSpots = useMemo(() => (cur ? placeholderSpots(cur.data) : []), [cur])
  const hasPh = phSpots.length > 0
  const compiled = useLatexCompile(api, generated, !!cur && !!user && ent.active && !starting && !blank && !startsBlank && !hasPh, cur?.id ?? null)
  // A design change (template, paper, size, colour) is itself a request to see the result: compile once its new source is ready.
  const compileNext = useRef(false)
  const [fabFor, setFabFor] = useState<string | null>(null)
  const { compile: compileNow, stale, compiling } = compiled
  // First load: the Fabricator plays from the moment a resume waits for its first PDF until that PDF has landed.
  // Has content, has never been compiled, and waits for the person to press Compile.
  const readyFirst = (startsBlank || hasPh) && !blank && !compiled.good && compiled.status === 'idle'
  const firstWait = !blank && !readyFirst && !compiled.unavailable && !compiled.good && compiled.status !== 'error'
  useEffect(() => { if (firstWait && curId) setFabFor(curId) }, [firstWait, curId])
  const glyphs = useMemo(() => (cur ? buildPlainText(cur.data).replace(/\s/g, '').length : 0), [cur])
  useEffect(() => { if (compileNext.current) { compileNext.current = false; if (!hasPh) void compileNow() } }, [generated, compileNow, hasPh])
  const blanksError = useCallback(() => {
    const where = phSpots.map((x) => x.charAt(0).toUpperCase() + x.slice(1)).join(', ')
    toast(`Real numbers not added yet. Replace the highlighted [blanks] in ${where} before you compile.`, 'err')
  }, [phSpots, toast])
  const updatePreview = useCallback((how: string) => {
    if (compiling || blank) return
    if (hasPh) return blanksError()
    track('writer_preview_updated', { how })
    void compileNow()
  }, [compiling, compileNow, blank, hasPh, blanksError])
  // Ctrl/Cmd+Enter and Ctrl/Cmd+S update the preview, as in Overleaf. The draft itself saves on its own.
  useEffect(() => {
    if (!cur || starting) return
    const k = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.altKey || e.shiftKey) return
      if (e.key !== 'Enter' && e.key.toLowerCase() !== 's') return
      e.preventDefault()
      updatePreview(e.key === 'Enter' ? 'shortcut_enter' : 'shortcut_s')
    }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [cur, starting, updatePreview])
  // A brief "up to date" after each update the person caused (not the first one when the resume opens).
  const [justUpdated, setJustUpdated] = useState(false)
  const firstGood = useRef(true)
  useEffect(() => { firstGood.current = true }, [cur?.id])
  useEffect(() => {
    if (!compiled.good) return
    if (firstGood.current) { firstGood.current = false; return }
    setJustUpdated(true)
    const t = setTimeout(() => setJustUpdated(false), 1800)
    return () => clearTimeout(t)
  }, [compiled.good])
  // On a narrow column the tab row scrolls sideways: keep the open tab in view.
  useEffect(() => { document.querySelector('.wtab[aria-selected="true"]')?.scrollIntoView({ inline: 'nearest', block: 'nearest' }) }, [tab])

  if (!ready || !loaded) return <div className="page"><PageLoader /></div>
  if (!user) return <div className="page"><AuthPrompt title="Sign in to build your resume" body="The Resume Builder turns your experience into a recruiter-ready, ATS-safe LaTeX resume." onSignIn={() => openAuth('Sign in to open the Resume Builder.')} /></div>
  if (!ent.active) {
    return (
      <div className="page">
        <div className="page-head"><div><h1>Resume Builder</h1></div></div>
        <LockCard feature="writer" />
      </div>
    )
  }

  const stage = level
  const parsedProfile = savedScan ? (savedScan.report.parsed as unknown as ResumeData) : null
  const create = (template: string, kind: StartKind) => {
    const market = prefs.currency === 'INR' ? 'in' : 'us'
    const data0 = kind === 'profile' && parsedProfile ? withIds(parsedProfile) : kind === 'sample' ? sampleResume(market) : emptyResume()
    const r = newResume(data0, template)
    setList((l) => [r, ...l])
    setCur(r)
    setStarting(false)
    setTitleDraft(null)
    setTab(kind === 'blank' ? 'contact' : 'experience')
    if (kind === 'profile') toast('Loaded your saved resume. Review each section, parsing isn’t perfect.')
    track('writer_started', { start: kind, template })
  }
  if (!cur || starting) {
    return <StartScreen stage={stage} profileName={parsedProfile ? (parsedProfile.basics?.name?.trim() || savedScan?.fileName || 'my saved resume') : null} onCreate={create} onCancel={cur ? () => setStarting(false) : undefined} />
  }

  const meta = templateById(cur.template)
  const setOpt = (o: Partial<BuildOpts>) => { for (const [k, v] of Object.entries(o)) track('writer_option_changed', { option: k, value: String(v) }); compileNext.current = true; patch((r) => ({ ...r, options: { ...r.options, ...o } })) }
  const guard = () => {
    if (!hasPh) return true
    blanksError()
    return false
  }
  const fname = slug(cur.data.basics.name || displayTitle(cur))

  const printPdf = (t0 = performance.now()) => {
    track('resume_pdf_downloaded', { template: cur.template, paper: cur.options.paper, method: 'print', duration_ms: Math.round(performance.now() - t0) })
    setPrinting(true)
    const done = () => { setPrinting(false); window.removeEventListener('afterprint', done) }
    window.addEventListener('afterprint', done)
    setTimeout(() => window.print(), 350)
  }
  // Download is always a PDF. The resume is typeset from clean LaTeX (a real text layer, single column, ATS-safe) on the compile
  // service. If the service is slow or unreachable, the browser's Save as PDF is used so the person is never stuck.
  const downloadPdf = async () => {
    if (!api || pdfBusy || !guard()) return
    setPdfBusy(true)
    const t0 = performance.now()
    try {
      const tex = buildLatex(cur.data, cur.template, { paper: cur.options.paper, fontSize: cur.options.fontSize, accent: cur.options.accent, boldMetrics: cur.options.boldMetrics })
      const slow = new Promise<null>((res) => setTimeout(() => res(null), 25000))
      const r = await Promise.race([api.compileLatex(tex).catch(() => null), slow])
      if (r?.ok && r.pdf) {
        compiled.adopt(tex, r) // the fresh PDF is also the newest preview
        const url = URL.createObjectURL(new Blob([new Uint8Array(r.pdf)], { type: 'application/pdf' }))
        const a = document.createElement('a')
        a.href = url
        a.download = `${fname}-resume.pdf`
        document.body.appendChild(a)
        a.click()
        a.remove()
        setTimeout(() => URL.revokeObjectURL(url), 2000)
        toast('PDF downloaded')
        track('resume_pdf_downloaded', { template: cur.template, paper: cur.options.paper, method: 'compiled', duration_ms: Math.round(performance.now() - t0) })
      } else {
        track('resume_pdf_failed', { template: cur.template, reason: r ? 'compile_error' : 'timeout' })
        printPdf(t0)
      }
    } finally {
      setPdfBusy(false)
    }
  }

  const activeIdx = TABS.findIndex((t) => t.id === tab)
  const exportMenu = (
    <button className="btn btn-dl" onClick={() => void downloadPdf()} disabled={pdfBusy || blank} aria-busy={pdfBusy} data-testid="export-btn">
      {pdfBusy ? <><Loader size="xs" tone="current" /> Preparing…</> : <><Icon name="download" size={17} /> Download PDF</>}
    </button>
  )

  // Preview: the real compiled PDF. The built-in HTML preview is only a fallback when no compiler is reachable.
  const showPdf = !!compiled.good?.pdf && !compiled.unavailable
  // Until this resume's own PDF is ready, show a quiet placeholder rather than an approximation that then jumps.
  const waiting = firstWait
  // While a compile runs, the last PDF stays readable but dims, and the bar above it says what is happening.
  const dim = compiling && !!compiled.good
  // First load plays the Fabricator until this resume's first PDF has landed.
  const fab = !!cur && fabFor === cur.id && (waiting || showPdf)
  const failed = compiled.status === 'error' && !stale && !!compiled.good
  // One header above the PDF, always in the same place: where the preview stands on the left, the way to update it on the right.
  const pvState = blank ? 'empty' : readyFirst ? 'ready' : compiling || !compiled.good ? 'busy' : stale ? 'stale' : failed ? 'error' : 'fresh'
  const bar = compiled.unavailable || (!compiled.good && !waiting && !readyFirst) ? null : (
    <div className={`pv-head is-${pvState === 'ready' ? 'stale' : pvState} ${justUpdated && pvState === 'fresh' ? 'just' : ''}`}>
      <span className="pv-status" role="status" aria-live="polite">
        {pvState === 'busy' ? <><Loader size="xs" />Compiling…</>
          : pvState === 'ready' ? <><span className="pv-dot" aria-hidden="true" />Ready to build your PDF</>
          : pvState === 'stale' ? <><span className="pv-dot" aria-hidden="true" />New changes</>
          : pvState === 'error' ? <><Icon name="x" size={14} />Couldn’t compile. Showing the last version.</>
          : <><Icon name="check" size={14} />Up to date</>}
      </span>
      <button className="pv-btn" onClick={() => updatePreview(pvState === 'error' ? 'retry' : 'button')} disabled={pvState === 'busy' || pvState === 'fresh'} data-testid="update-preview"
        title={`Compile (${IS_MAC ? '⌘' : 'Ctrl'}+Enter)`}>
        <Icon name="refresh" size={14} />{pvState === 'error' ? 'Try again' : 'Compile'}
        <kbd className="pv-kbd" aria-hidden="true">{IS_MAC ? '⌘↵' : 'Ctrl ↵'}</kbd>
      </button>
    </div>
  )
  const pdf = compiled.good?.pdf
  const openPreview = () => {
    if (tab === 'finish' || blank) return
    lastTab.current = tab
    setTab('finish')
    if (!inPreview) nav(loc.pathname + loc.search, { state: { ...((loc.state as object | null) ?? {}), pv: true } })
    window.scrollTo(0, 0)
  }
  const closePreview = () => { if (inPreview) nav(-1); else setTab(lastTab.current); window.scrollTo(0, 0) }
  // Before the first PDF lands the dock still reads as ready: opening the preview then plays the Fabricator there.
  const dockState = blank ? 'empty' : readyFirst ? 'ready' : !compiled.good ? 'fresh' : pvState
  const dockText: Record<string, [string, string]> = {
    empty: ['Nothing to preview yet', 'Add your details to build the PDF'],
    ready: ['Ready to build', 'Compile to see your PDF'],
    busy: ['Compiling…', 'Your new PDF is on its way'],
    stale: ['New changes', 'Your preview is behind your edits'],
    error: ['Couldn’t compile', 'Tap Try again'],
    fresh: [justUpdated ? 'Updated' : 'Up to date', 'Tap to open the preview'],
  }
  const dock = isPhone && tab !== 'finish' && !compiled.unavailable ? (
    <div className={`pdock is-${dockState} ${justUpdated && dockState === 'fresh' ? 'just' : ''}`} role="region" aria-label="Preview">
      <button type="button" className="pdock-main" onClick={openPreview} disabled={blank}>
        <span className="pdock-thumb" aria-hidden="true"><u /><u /><u /><u /><u /><u /><i className="pdock-scan" /></span>
        <span className="pdock-text" role="status" aria-live="polite">
          <b>{dockState === 'busy' ? <Loader size="xs" /> : dockState === 'stale' || dockState === 'ready' ? <span className="pv-dot" aria-hidden="true" /> : dockState === 'error' ? <Icon name="x" size={14} /> : dockState === 'empty' ? null : <Icon name="check" size={14} />}{dockText[dockState][0]}</b>
          <small>{dockText[dockState][1]}</small>
        </span>
      </button>
      {dockState === 'stale' || dockState === 'error' || dockState === 'ready'
        ? <button type="button" className="pdock-btn pri" onClick={() => { openPreview(); updatePreview(dockState === 'error' ? 'retry' : 'dock') }}>{dockState === 'error' ? 'Try again' : 'Compile'}</button>
        : <button type="button" className="pdock-btn" onClick={openPreview} disabled={blank}>Preview <Icon name="chevronRight" size={15} /></button>}
    </div>
  ) : null
  const emptyPreview = (
    <div className="pv-empty" data-testid="pv-empty">
      <div className="pv-empty-doc" aria-hidden="true"><u /><u /><u /><u /><u /><u /><u /></div>
      <b>Your resume appears here</b>
      <span>Start with your name and headline in Contact. The PDF builds once there is something to show.</span>
      {tab !== 'contact' && tab !== 'finish' && <button type="button" className="btn btn-2 sm" onClick={() => { lastTab.current = 'contact'; setTab('contact') }}>Go to Contact</button>}
    </div>
  )
  const readyPreview = (
    <>
      {bar}
      <div className="pv-empty is-ready" data-testid="pv-ready">
        <div className="pv-empty-doc" aria-hidden="true"><u /><u /><u /><u /><u /><u /><u /></div>
        <b>Your PDF is ready to build</b>
        <span>Compile when you’re ready to see it. Keep editing as long as you like first.</span>
        <button type="button" className="btn" onClick={() => updatePreview('first')}><Icon name="refresh" size={15} /> Compile</button>
      </div>
    </>
  )
  const preview = (style?: React.CSSProperties) => blank ? emptyPreview : readyFirst ? readyPreview : showPdf || waiting
    ? (
      <>
        {bar}
        <div className={`paper-wrap pdf-wrap ${dim ? 'is-updating' : ''} ${fab ? 'is-fab' : ''}`} style={style} data-testid={showPdf ? 'pdf-preview' : undefined} aria-busy={dim || waiting}>
          <MissionControl active={dim && !fab} glyphs={glyphs} pageWidthPt={cur.options.paper === 'a4' ? 595 : 612}>
            {pdf && <PdfView bytes={pdf} label={`${displayTitle(cur)} preview`} />}
          </MissionControl>
          {fab && <Fabricator ready={showPdf} aspect={cur.options.paper === 'a4' ? 210 / 297 : 8.5 / 11} onDone={() => setFabFor(null)} />}
          {waiting && <span className="pl-sr" role="status">Preparing your preview</span>}
        </div>
      </>
    )
    : <div className="paper-wrap" style={style}>
        <ResumePreview data={cur.data} template={cur.template} accent={cur.options.accent} paper={cur.options.paper} fontSize={cur.options.fontSize} boldMetrics={cur.options.boldMetrics} />
        {compiled.status === 'error' && <div className="pdf-note" role="status" data-testid="pdf-fallback">The PDF preview is unavailable right now. This is a close approximation.</div>}
      </div>

  const sectionBody = () => {
    switch (tab) {
      case 'contact':
        return (
          <div className="wcard"><h3 className="wh">Contact</h3><p className="muted wsub">Plain text only: ATS systems read this block first.</p>
            <div className="grid2">
              <F label="Full name" value={cur.data.basics.name} onChange={(v) => data((d) => (d.basics.name = v))} />
              <F label="Headline" value={cur.data.basics.headline} onChange={(v) => data((d) => (d.basics.headline = v))} />
              <F label="Email" type="email" value={cur.data.basics.email} onChange={(v) => data((d) => (d.basics.email = v))} />
              <F label="Phone" value={cur.data.basics.phone} onChange={(v) => data((d) => (d.basics.phone = v))} />
              <F label="Location" value={cur.data.basics.location} onChange={(v) => data((d) => (d.basics.location = v))} />
              <F label="LinkedIn" value={cur.data.basics.linkedin} placeholder="linkedin.com/in/…" onChange={(v) => data((d) => (d.basics.linkedin = v))} />
              <F label="GitHub" value={cur.data.basics.github ?? ''} placeholder="github.com/…" onChange={(v) => data((d) => (d.basics.github = v))} />
              <F label="Portfolio / website" value={cur.data.basics.website} onChange={(v) => data((d) => (d.basics.website = v))} />
            </div>
          </div>
        )
      case 'summary':
        return (
          <div className="wcard"><h3 className="wh">Summary</h3><p className="muted wsub">Two lines: who you are, your best proof point, what you want next.</p>
            <AiField
              field="summary"
              label="Summary"
              rows={5}
              minLength={0}
              value={cur.data.summary}
              onChange={(v) => data((d) => (d.summary = v))}
              check={() => (!cur.data.summary.trim() && !cur.data.basics.headline?.trim() && !cur.data.experience.some((x) => x.title.trim() || x.company.trim()) ? 'Add a role in Experience or a rough summary first, then rewrite it.' : null)}
              request={async () => {
                const ctx = summaryContext(cur.data)
                try {
                  return await api!.rewriteSummary(cur.data.summary, ctx, level)
                } catch (e) {
                  if (e instanceof ApiError && e.code === 'ai_not_configured') return (await import('../lib/rewrite')).localSummary(cur.data.summary, ctx)
                  throw e
                }
              }}
            />
          </div>
        )
      case 'experience':
        return (
          <div className="stack">
            <p className="muted wsub" style={{ margin: '0 2px' }}>One bullet per achievement: start with a verb and add a number where you have one.</p>
            {cur.data.experience.map((x, xi) => (
              <div className="wcard" key={x.id}>
                <div className="row" style={{ justifyContent: 'space-between' }}><h3 className="wh">{x.company || x.title || `Role ${xi + 1}`}</h3><div className="row" style={{ gap: 6 }}><button className="btn sm ghost" disabled={xi === 0} onClick={() => data((d) => { const e = d.experience; [e[xi - 1], e[xi]] = [e[xi], e[xi - 1]] })} aria-label="Move role up"><Icon name="up" size={14} /></button><button className="btn sm ghost" onClick={() => data((d) => d.experience.splice(xi, 1))} aria-label="Remove role"><Icon name="trash" size={14} /></button></div></div>
                <div className="grid2" style={{ marginTop: 10 }}>
                  <F label="Company" value={x.company} onChange={(v) => data((d) => (d.experience[xi].company = v))} />
                  <F label="Title" value={x.title} onChange={(v) => data((d) => (d.experience[xi].title = v))} />
                  <F label="Start" value={x.start} placeholder="Mon YYYY" onChange={(v) => data((d) => (d.experience[xi].start = v))} />
                  <F label="End" value={x.end} placeholder="Present" onChange={(v) => data((d) => (d.experience[xi].end = v))} />
                  <F label="Location" value={x.location} onChange={(v) => data((d) => (d.experience[xi].location = v))} />
                </div>
                <div style={{ marginTop: 14 }}><Bullets items={x.bullets} role={x.title} level={level} onChange={(b) => data((d) => (d.experience[xi].bullets = b))} /></div>
              </div>
            ))}
            <button className="btn ghost" style={{ justifySelf: 'start' }} onClick={() => { track('writer_section_added', { section: 'experience' }); data((d) => d.experience.push({ id: uid(), company: '', title: '', location: '', start: '', end: '', bullets: ['', '', ''] })) }}><Icon name="plus" size={16} /> Add role</button>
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
                  <F label="Tag" value={p.tag} onChange={(v) => data((d) => (d.projects[pi].tag = v))} />
                  <F label="Link" value={p.link} onChange={(v) => data((d) => (d.projects[pi].link = v))} />
                </div>
                <div style={{ marginTop: 14 }}><Bullets items={p.bullets} role={p.name} level={level} onChange={(b) => data((d) => (d.projects[pi].bullets = b))} /></div>
              </div>
            ))}
            <button className="btn ghost" style={{ justifySelf: 'start' }} onClick={() => { track('writer_section_added', { section: 'projects' }); data((d) => d.projects.push({ id: uid(), name: '', tag: '', link: '', bullets: ['', ''] })) }}><Icon name="plus" size={16} /> Add project</button>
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
            <button className="btn ghost" style={{ justifySelf: 'start' }} onClick={() => { track('writer_section_added', { section: 'education' }); data((d) => d.education.push({ id: uid(), school: '', degree: '', location: '', start: '', end: '', details: '' })) }}><Icon name="plus" size={16} /> Add education</button>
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
              <button className="btn ghost" style={{ justifySelf: 'start' }} onClick={() => { track('writer_section_added', { section: 'skills' }); data((d) => d.skills.push({ id: uid(), label: '', items: '' })) }}><Icon name="plus" size={16} /> Add group</button>
            </div>
          </div>
        )
      case 'certifications':
        return (
          <div className="wcard"><h3 className="wh">Certifications</h3><p className="muted wsub">One per line: name, issuer, year. Only ones a recruiter for this role would value.</p>
            <LineList items={extra('Certifications')} onChange={(v) => setExtra('Certifications', v)} placeholder="Certified Scrum Product Owner (CSPO), Scrum Alliance, 2023" addLabel="Add certification" multiline />
          </div>
        )
      case 'achievements':
        return (
          <div className="stack">
            <div className="wcard"><h3 className="wh">Achievements</h3><p className="muted wsub">Awards and recognition, one per line, with who gave it and when.</p>
              <LineList items={extra('Achievements')} onChange={(v) => setExtra('Achievements', v)} placeholder="CEO Award for Product Excellence, Acme, 2024" addLabel="Add achievement" multiline />
            </div>
            {cur.data.extras.filter((x) => !STD_EXTRA.test(x.title)).map((x) => (
              <div className="wcard" key={x.id}>
                <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
                  <h3 className="wh" style={{ margin: 0 }}>{x.title || 'Other'}</h3>
                  <button className="btn sm ghost" onClick={() => data((d) => { d.extras = d.extras.filter((e) => e.id !== x.id) })}><Icon name="trash" size={14} /> Remove section</button>
                </div>
                <LineList items={x.items} onChange={(v) => data((d) => { const g = d.extras.find((e) => e.id === x.id); if (g) g.items = v })} placeholder="" addLabel="Add line" />
              </div>
            ))}
          </div>
        )
      default:
        return null
    }
  }

  const score = live
  // The tab strip fades at its right edge only while more tabs are hidden past it.
  const markEnd = (el: HTMLElement) => el.classList.toggle('at-end', el.scrollLeft + el.clientWidth >= el.scrollWidth - 2)
  const tabsEdge = (el: HTMLDivElement | null) => {
    if (!el) return
    markEnd(el)
    const ro = new ResizeObserver(() => markEnd(el))
    ro.observe(el)
    return () => ro.disconnect()
  }
  const tabsRow = (
    <div className="wtabs" role="tablist" aria-label="Resume sections">
      <div className="wtabs-in" ref={tabsEdge} onScroll={(e) => markEnd(e.currentTarget)} style={{ ['--ix' as string]: Math.max(activeIdx, 0) }}>
        <i className="wtab-ind" />
        {TABS.map((t) => <button key={t.id} role="tab" aria-selected={tab === t.id} className="wtab" onClick={() => { lastTab.current = t.id; setTab(t.id) }}>{t.label}</button>)}
      </div>
      <button className="btn btn-2 wfinish-row" onClick={openPreview} disabled={blank}>Preview <Icon name="chevronRight" size={15} /></button>
    </div>
  )
  const finishBtn = tab === 'finish'
    ? <button className="btn btn-2 wclose" onClick={closePreview} aria-label="Back to editing"><Icon name="edit" size={15} /> Edit</button>
    : <button className="btn btn-2 wfinish-top" onClick={openPreview} disabled={blank} title={blank ? 'Add your details first' : undefined}>Preview <Icon name="chevronRight" size={15} /></button>

  const fileMenu = (compact?: boolean) => (
    <FileMenu
      compact={compact}
      list={list.some((r) => r.id === cur.id) ? list : [cur, ...list]}
      cur={cur}
      onNew={() => setStarting(true)}
      onTemplate={() => setTplOpen(true)}
      onCopy={() => { const r = { ...structuredClone(cur), id: uid(), title: `${displayTitle(cur)} (copy)`, updatedAt: new Date().toISOString() }; setList((l) => [r, ...l]); setCur(r); toast('Made a copy') }}
      onRename={() => titleRef.current?.focus()}
      onOpen={(id) => { const r = list.find((x) => x.id === id); if (r) { pristine.current = r; setCur(r) } }}
      onDelete={() => { if (!window.confirm(`Delete “${displayTitle(cur)}”? This cannot be undone.`)) return; saver.current?.dispose(); api?.deleteResume(cur.id); const rest = list.filter((x) => x.id !== cur.id); setList(rest); setCur(rest[0] ?? null) }}
    />
  )
  const titleInput = (
    <input
      ref={titleRef}
      className="doc-title"
      style={{ width: `${Math.min(Math.max((titleDraft ?? displayTitle(cur)).length + 2, 14), 40)}ch` }}
      value={titleDraft ?? displayTitle(cur)}
      placeholder="Untitled resume"
      aria-label="Resume name"
      spellCheck={false}
      onFocus={(e) => { setTitleDraft(displayTitle(cur)); e.currentTarget.select() }}
      onChange={(e) => setTitleDraft(e.target.value)}
      onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') { setTitleDraft(null); e.currentTarget.blur() } }}
      onBlur={() => {
        if (titleDraft === null) return
        const v = titleDraft.trim()
        // Leaving the automatic name alone keeps it automatic, so it follows the person's name.
        patch((r) => ({ ...r, title: !v || v === autoTitle(r.data) ? '' : v }))
        setTitleDraft(null)
      }}
    />
  )
  const sc = live ? (live.overall >= 70 ? 'good' : live.overall >= 50 ? 'mid' : 'low') : ''
  // Phones: one standard app bar. Editing: name and save state, score, File menu. Preview: back, status, Design.
  const phoneBar = tab !== 'finish' ? (
    <header className="mbar">
      <div className="mbar-t">
        {titleInput}
        <span className={`mbar-sub ${saveState}`} role="status" aria-live="polite">{saveState === 'saving' ? 'Saving…' : saveState === 'error' ? 'Not saved: offline. Kept on this device.' : 'Saved'}</span>
      </div>
      {live ? <Link to="/score" className={`mscore ${sc}`} style={{ ['--v' as string]: live.overall }} aria-label={`Score ${live.overall} out of 100. Open the full review`}><b>{live.overall}</b></Link>
        : <span className="mscore" style={{ ['--v' as string]: 0 }} role="img" aria-label="No score yet: add your details"><b>–</b></span>}
      {fileMenu(true)}
    </header>
  ) : (
    <header className="mbar is-pv">
      <button type="button" className="mbar-icon" onClick={closePreview} aria-label="Back to editing"><Icon name="back" size={22} /></button>
      <div className="mbar-t">
        <b className="mbar-title">Preview</b>
        <span className={`mbar-sub pv-${pvState}`} role="status" aria-live="polite">
          {pvState === 'empty' ? <>Nothing to preview yet</>
            : pvState === 'ready' ? <><span className="pv-dot" aria-hidden="true" />Not compiled yet</>
            : pvState === 'busy' ? <><Loader size="xs" />Compiling…</>
            : pvState === 'stale' ? <><span className="pv-dot" aria-hidden="true" />New changes</>
            : pvState === 'error' ? <><Icon name="x" size={13} />Couldn’t compile</>
            : <><Icon name="check" size={13} />{justUpdated ? 'Updated' : 'Up to date'}</>}
        </span>
      </div>
      <button type="button" className="mbar-act" onClick={() => setDesignOpen(true)} aria-haspopup="dialog" aria-expanded={designOpen}><Icon name="sliders" size={18} />Design</button>
    </header>
  )
    return (
    <div className="page writer-page" style={{ maxWidth: 1440 }}>
      {isPhone ? phoneBar : <div className="writer-bar">
        {fileMenu()}
        {titleInput}
        <div className="bar-right">
          {saveState !== 'idle' && (
            <span className={`save-ind ${saveState}`} role="status" aria-live="polite">
              {saveState === 'saving' ? 'Saving…' : saveState === 'saved' ? '✓ Saved' : 'Not saved: check your connection. Your draft is kept on this device.'}
            </span>
          )}
          {live ? <div className={`live-score ${live.overall >= 70 ? 'good' : live.overall >= 50 ? 'mid' : 'low'}`} title="Live PM-resume score of your current draft, out of 100"><span>Score</span><b>{live.overall}</b></div>
            : <div className="live-score none" title="Add your details to get a score"><span>Score</span><b>–</b></div>}
          {finishBtn}
          {exportMenu}
        </div>
      </div>}

      {tab !== 'finish' ? (
        <div className={`writer ${mobileView ? 'show-preview' : ''}`}>
          <div className="edit-col">
            {tabsRow}
            <div key={tab} style={{ animation: 'tabIn .45s var(--ease) both' }}>{sectionBody()}</div>
          </div>
          <div className="preview-col">
            {!isPhone && preview()}
          </div>
        </div>
      ) : (
        <div className="finish" style={{ animation: 'tabIn .45s var(--ease) both' }}>
          <div className="fmain">
            {(() => {
              const tool = (
            <div className={`ftool ${designOpen ? 'open' : ''}`} id="ftool" role={isPhone ? 'dialog' : undefined} aria-label="Design options" onKeyDown={(e) => { if (e.key === 'Escape') setDesignOpen(false) }}>
                  {isPhone && <div className="fsheet-head"><b>Design</b><button type="button" className="mbar-act" onClick={() => setDesignOpen(false)}>Done</button></div>}
                  {isPhone && <button type="button" className="fopt fopt-tpl" onClick={() => { setDesignOpen(false); setTplOpen(true) }}><span className="ftl">Template</span><span className="fopt-v">{templateById(cur.template).name}<Icon name="chevronRight" size={15} /></span></button>}
                  <div className="fopt"><span className="ftl">Paper</span><div className="seg" role="group" aria-label="Paper"><button aria-pressed={cur.options.paper === 'letter'} onClick={() => setOpt({ paper: 'letter' })}>US Letter</button><button aria-pressed={cur.options.paper === 'a4'} onClick={() => setOpt({ paper: 'a4' })}>A4</button></div></div>
                  <div className="fopt"><span className="ftl">Font size</span><div className="seg" role="group" aria-label="Font size"><button aria-pressed={cur.options.fontSize === 10} onClick={() => setOpt({ fontSize: 10 })}>10pt</button><button aria-pressed={cur.options.fontSize === 11} onClick={() => setOpt({ fontSize: 11 })}>11pt</button></div></div>
                  {meta.accentChoices.length > 1 && <div className="fopt"><span className="ftl">Accent</span><div className="row" style={{ gap: 8 }} role="group" aria-label="Accent colour">{meta.accentChoices.map((c) => <button key={c} className="swatch" style={{ background: `#${c}` }} aria-label={`Accent #${c}`} aria-pressed={cur.options.accent === c} onClick={() => setOpt({ accent: c })} />)}</div></div>}
                  <div className="fopt"><span className="ftl">Bold metrics</span><label className="row" style={{ gap: 8, fontSize: '0.84rem', color: 'var(--text-2)' }}><button type="button" className={`tog2 ${cur.options.boldMetrics ? 'on' : ''}`} aria-pressed={cur.options.boldMetrics} onClick={() => setOpt({ boldMetrics: !cur.options.boldMetrics })} aria-label="Bold metrics" />Bold metrics</label></div>
                </div>
              )
              // On phones the options open as a bottom sheet, mounted on the body so the page's own transforms cannot trap it.
              return !isPhone ? tool : designOpen ? createPortal(<div className="fsheet-root"><button type="button" className="fsheet-bd" aria-label="Close design options" onClick={() => setDesignOpen(false)} />{tool}</div>, document.body) : null
            })()}
            {preview({ marginTop: 10 })}
          </div>
          <div className="fside">
            <div className="wcard" style={{ textAlign: 'center' }}>
              <SemiGauge value={score?.overall ?? 0} size={230} />
              <p className="faint" style={{ fontSize: '0.78rem', marginTop: 6 }}>Live score of this draft</p>
              <Link to="/score" className="btn ghost block" style={{ marginTop: 12 }}>Run the full review</Link>
            </div>
            <div className="wcard">
              <div className="tag" style={{ border: 0, padding: 0, height: 'auto', marginBottom: 10, display: 'flex' }}>Fix backlog</div>
              {(score?.findings ?? []).slice(0, 4).map((f) => (<div key={f.id} className="row" style={{ alignItems: 'flex-start', flexWrap: 'nowrap', marginBottom: 8, fontSize: '0.86rem' }}><span className={`chip ${f.priority.toLowerCase()}`}>{f.priority}</span><span>{f.title}</span></div>))}
              {(score?.findings.length ?? 0) === 0 && <span className="muted" style={{ fontSize: '0.88rem' }}>Looking sharp. Nothing to fix.</span>}
            </div>
          </div>
        </div>
      )}

      {dock}
      {isPhone && tab === 'finish' && (
        <div className="pfoot">
          {blank ? <button className="btn lg block" disabled><Icon name="download" size={17} /> Download PDF</button>
            : pvState === 'stale' || pvState === 'error' || pvState === 'ready'
            ? <button className="btn lg block" onClick={() => updatePreview(pvState === 'error' ? 'retry' : 'footer')}>{pvState === 'error' ? 'Try again' : 'Compile'}</button>
            : <button className="btn lg block" onClick={() => void downloadPdf()} disabled={compiling || pdfBusy}>{compiling ? <><Loader size="xs" tone="current" /> Compiling…</> : pdfBusy ? <><Loader size="xs" tone="current" /> Preparing…</> : <><Icon name="download" size={17} /> Download PDF</>}</button>}
        </div>
      )}
      {tab !== 'finish' && (
        <button className="btn lg" style={{ position: 'fixed', right: 16, bottom: 'calc(5.2rem + var(--safe-b))', zIndex: 25 }} id="mobile-toggle" aria-label={mobileView ? 'Back to editing' : 'Preview resume'} onClick={() => setMobileView((v) => !v)}>
          <Icon name={mobileView ? 'edit' : 'eye'} size={18} /> <span className="bl-fab">{mobileView ? 'Edit' : 'Preview'}</span>
        </button>
      )}
      <style>{`#mobile-toggle{display:none}@media(min-width:641px) and (max-width:900px){#mobile-toggle{display:inline-flex}}`}</style>
      <TemplateModal open={tplOpen} onClose={() => setTplOpen(false)} data={cur.data} current={cur.template} stage={level} onPick={(id) => { if (id !== cur.template) track('writer_template_changed', { from: cur.template, to: id }); compileNext.current = true; patch((r) => ({ ...r, template: id, options: { ...r.options, accent: templateById(id).accentDefault, fontSize: templateById(id).fontSize } })) }} />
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
