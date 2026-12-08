import { useVisitorCurrency } from '../geo'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useApp } from '../../state/app'
import { analysisStore } from './store'
import { collectSubmission } from './collect'
import { SCAN_MS, scanPlan, type ScanStage } from './scan'
import { mergePicks } from './autofill'
import { captureError, fileTypeOf, track } from '../analytics'
import { readResume, ResumeReadError, runAnalysis, suggest, type LoadedResume, type Picks, type Why } from './analyze'
import { preloadReport } from '../../components/g/reportScreens'

const THEME_KEY = 'productrez_theme'
const read = () => { try { return localStorage.getItem(THEME_KEY) } catch { return null } }
const write = (v: string) => { try { localStorage.setItem(THEME_KEY, v) } catch { /* private mode */ } }

export type Theme = 'light' | 'dark'

export function useTheme(): [Theme, () => void] {
  const mql = typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: dark)') : null
  const [theme, setTheme] = useState<Theme>(() => (read() as Theme | null) ?? (mql?.matches ? 'dark' : 'light'))
  useEffect(() => {
    if (!mql) return
    const on = (e: MediaQueryListEvent) => { if (!read()) setTheme(e.matches ? 'dark' : 'light') }
    mql.addEventListener('change', on)
    return () => mql.removeEventListener('change', on)
  }, [mql])
  return [theme, () => setTheme((t) => { const n = t === 'dark' ? 'light' : 'dark'; write(n); return n })]
}

export function useMedia(q: string): boolean {
  const [m, setM] = useState(() => (typeof matchMedia === 'function' ? matchMedia(q).matches : false))
  useEffect(() => {
    const l = matchMedia(q)
    const on = () => setM(l.matches)
    on()
    l.addEventListener('change', on)
    return () => l.removeEventListener('change', on)
  }, [q])
  return m
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** The free resume check, as run from a marketing page. `surface` names that page in analytics. */
export function useLanding(surface: 'landing' | 'ats_checker' = 'landing') {
  const { user, openAuth, setPrefs, api } = useApp()
  const go = useNavigate()
  const [loaded, setLoaded] = useState<LoadedResume | null>(null)
  const [reading, setReading] = useState(false)
  const [fileError, setFileError] = useState('')
  // Pay is always in the visitor's own currency (rupees in India, dollars elsewhere), never picked or read from the resume.
  const money = useVisitorCurrency()
  const [picks, setPicks] = useState<Picks>({ level: null, track: null, company: null, currency: money })
  useEffect(() => { setPicks((p) => (p.currency === money ? p : { ...p, currency: money })) }, [money])
  const [autofilled, setAutofilled] = useState(false)
  const autoRef = useRef<Picks | null>(null)
  const [auto, setAuto] = useState<Picks | null>(null)
  const [why, setWhy] = useState<Why | null>(null)
  // A currency the person chooses by hand is remembered for onboarding and the account. A detected one is not.
  const picksRef = useRef(picks)
  picksRef.current = picks
  const setCurrency = useCallback((currency: Picks['currency']) => {
    if (currency && currency !== picksRef.current.currency) track('resume_pick_changed', { surface, field: 'currency', value: currency, was_autofilled: false })
    setPicks((p) => ({ ...p, currency })); if (currency) setPrefs({ currency })
  }, [setPrefs, surface])
  /** The chips call this with the whole next set; each field the person changed by hand is one event. */
  const choosePicks = useCallback((next: Picks) => {
    const prev = picksRef.current
    for (const k of ['level', 'track', 'company'] as const) {
      if (next[k] && next[k] !== prev[k]) track('resume_pick_changed', { surface, field: k, value: String(next[k]), was_autofilled: !!autoRef.current?.[k] && autoRef.current[k] === prev[k] })
    }
    setPicks(next)
  }, [surface])
  const [jd, setJd] = useState('')
  const [jdOpen, setJdOpenRaw] = useState(false)
  const setJdOpen = useCallback((open: boolean) => { setJdOpenRaw(open); track('job_description_toggled', { surface, open }) }, [surface])
  const [toast, setToast] = useState('')
  const [nudge, setNudge] = useState(0)
  const [scan, setScan] = useState<{ open: boolean; plan: ScanStage[] | null }>({ open: false, plan: null })
  const tt = useRef<number | undefined>(undefined)

  const say = useCallback((msg: string) => {
    setToast(msg); setNudge((n) => n + 1)
    window.clearTimeout(tt.current)
    tt.current = window.setTimeout(() => setToast(''), 2800)
  }, [])
  const nudgeOnly = useCallback(() => setNudge((n) => n + 1), [])

  const onFile = useCallback(async (file: File | undefined | null) => {
    if (!file) return
    setFileError(''); setReading(true); setLoaded(null); setAutofilled(false)
    try {
      const r = await readResume(file)
      const s = await suggest(r)
      if (s.message) { setFileError(s.message); track('resume_upload_failed', { surface, file_type: fileTypeOf(file), reason: 'not_a_resume' }); return }
      setLoaded(r)
      track('resume_uploaded', { surface, file_type: fileTypeOf(file), size_kb: Math.round(file.size / 1024), pages: r.pageCount, autofilled: !!(s.picks.level || s.picks.track || s.picks.company) })
      // Take the previous auto-picks now: the updater below runs later, after the ref has been moved on to the new suggestion.
      const prevAuto = autoRef.current
      setPicks((p) => mergePicks(p, prevAuto, s.picks))
      autoRef.current = s.picks; setAuto(s.picks); setWhy(s.why ?? null)
      setAutofilled(true)
    } catch (e) {
      setFileError(e instanceof ResumeReadError ? e.message : 'We could not read that file. Try a text-based PDF or DOCX.')
      track('resume_upload_failed', { surface, file_type: fileTypeOf(file), reason: e instanceof ResumeReadError ? 'unreadable' : 'error' })
    } finally {
      setReading(false)
    }
  }, [surface])

  const review = useCallback(async () => {
    if (!loaded) { say(fileError ? 'Fix the file above, then try again.' : 'Please upload your resume first.'); track('resume_review_failed', { surface, reason: fileError ? 'bad_file' : 'no_file' }); return }
    if (!picks.currency) { say('Pick the currency for pay first: tap the last chip.'); track('resume_review_failed', { surface, reason: 'no_currency' }); return }
    const t0 = performance.now()
    preloadReport() // the report opens when the check has played, several seconds from now
    track('resume_review_started', { surface, has_job_description: !!jd.trim(), level: picks.level, track: picks.track, company: picks.company, currency: picks.currency })
    try {
      // The score is computed at once. The review then plays for a full read so each stage can show what it found.
      const a = await runAnalysis(loaded, picks, jd)
      collectSubmission(api, a, 'landing')
      track('resume_scored', { surface, score: a.report.overall, level: picks.level, track: picks.track, company: picks.company, market: a.report.contextUsed?.market ?? null, has_job_description: !!jd.trim(), duration_ms: Math.round(performance.now() - t0) })
      setScan({ open: true, plan: scanPlan(a.report) })
      await sleep(SCAN_MS + 400)
      analysisStore.set(a)
      setScan({ open: false, plan: null })
      go('/report')
    } catch (e) {
      setScan({ open: false, plan: null })
      say('Something went wrong reading that resume. Please try another file.')
      track('resume_review_failed', { surface, reason: 'analysis_error' })
      captureError(e, { where: 'landing_review' })
    }
  }, [loaded, picks, jd, fileError, say, go, api, surface])

  return { user, openAuth, go, loaded, reading, fileError, picks, setPicks: choosePicks, setCurrency, autofilled, auto, why, jd, setJd, jdOpen, setJdOpen, toast, nudge, nudgeOnly, onFile, review, scan, say }
}

export type Landing = ReturnType<typeof useLanding>
