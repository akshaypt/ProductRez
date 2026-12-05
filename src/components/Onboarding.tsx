import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import '../styles/signin.css'
import { useApp, type Prefs } from '../state/app'
import { useFocusTrap } from '../lib/useFocusTrap'
import { track } from '../lib/analytics'

// First-run setup: one question, asked once per account (see reconcileSetup in state/app). Currency is not asked:
// it comes from the resume on the first score and can be changed in Account.

const OPTIONS: { id: Prefs['stage']; title: string; years: string; bars: number }[] = [
  { id: 'apm', title: 'Associate PM', years: '0–2 years', bars: 1 },
  { id: 'pm', title: 'Product Manager', years: '2–5 years', bars: 2 },
  { id: 'senior', title: 'Senior PM', years: '5–8 years', bars: 3 },
  { id: 'lead', title: 'Lead / Group PM', years: '8+ years', bars: 4 },
]

function resolvedTheme(): 'light' | 'dark' {
  const t = document.documentElement.getAttribute('data-theme')
  if (t === 'light' || t === 'dark') return t
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

export function Onboarding() {
  const { user, needsOnboarding, finishOnboarding } = useApp()
  const open = !!user && needsOnboarding
  const [stage, setStage] = useState<Prefs['stage'] | null>(null)
  const trap = useFocusTrap<HTMLDivElement>(open)
  const group = useRef<HTMLDivElement>(null)
  // Focus the dialog itself, so nothing looks chosen before the person chooses.
  useEffect(() => { if (open) setTimeout(() => trap.current?.focus(), 0) }, [open]) // eslint-disable-line react-hooks/exhaustive-deps
  if (!open) return null

  const done = () => { if (!stage) return; track('onboarding_completed', { stage, currency: null }); finishOnboarding({ stage }) }
  const skip = () => { track('onboarding_completed', { stage: 'skipped', currency: null }); finishOnboarding({}) }
  // Arrow keys move between options, as in any radio group.
  const onKey = (e: React.KeyboardEvent) => {
    const k = e.key
    if (!['ArrowDown', 'ArrowRight', 'ArrowUp', 'ArrowLeft'].includes(k)) return
    e.preventDefault()
    const i = Math.max(0, OPTIONS.findIndex((o) => o.id === stage))
    const n = stage ? (i + (k === 'ArrowDown' || k === 'ArrowRight' ? 1 : -1) + OPTIONS.length) % OPTIONS.length : 0
    setStage(OPTIONS[n].id)
    group.current?.querySelectorAll<HTMLElement>('[role=radio]')[n]?.focus()
  }

  return createPortal(
    <div className="si-overlay" data-theme={resolvedTheme()} role="presentation">
      <div className="si-card ob-card" ref={trap} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="ob-title">
        <button type="button" className="ob-skip" onClick={skip}>Skip</button>
        <div className="si-head ob-head">
          <h2 id="ob-title">What’s your current level?</h2>
          <p>We’ll score your resume against this bar.</p>
        </div>
        <div className="ob-opts" role="radiogroup" aria-labelledby="ob-title" ref={group} onKeyDown={onKey}>
          {OPTIONS.map((o, i) => {
            const on = stage === o.id
            return (
              <button key={o.id} type="button" role="radio" aria-checked={on} tabIndex={on || (!stage && i === 0) ? 0 : -1}
                className={'ob-opt' + (on ? ' on' : '')} onClick={() => setStage(o.id)}>
                <span className="ob-bars" aria-hidden="true">{[1, 2, 3, 4].map((b) => <i key={b} className={b <= o.bars ? 'f' : ''} />)}</span>
                <span className="ob-txt"><b>{o.title}</b><span>{o.years}</span></span>
                <span className="ob-tick" aria-hidden="true"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={3.5} strokeLinecap="round" strokeLinejoin="round"><path d="M20 6 9 17l-5-5" /></svg></span>
              </button>
            )
          })}
        </div>
        <button type="button" className="si-btn primary ob-go" disabled={!stage} onClick={done}>Continue</button>
      </div>
    </div>,
    document.body,
  )
}
