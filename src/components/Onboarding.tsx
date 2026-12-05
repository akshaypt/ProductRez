import { useFocusTrap } from '../lib/useFocusTrap'
import { useState } from 'react'
import { useApp, type Prefs } from '../state/app'
import { LEVELS } from '../lib/g/data'
import { track } from '../lib/analytics'

const HINT: Record<Prefs['stage'], string> = {
  apm: 'Breaking in, or your first years in product',
  pm: 'Owning a product or area day to day',
  senior: 'Leading a product line and mentoring',
  lead: 'Leading PMs or a group of products',
}
const STAGES: { id: Prefs['stage']; t: string; d: string }[] = LEVELS.map((l) => ({ id: l.v, t: l.label, d: HINT[l.v] }))

export function Onboarding() {
  const { user, prefs, needsOnboarding, finishOnboarding } = useApp()
  const [stage, setStage] = useState<Prefs['stage']>(prefs.stage)
  const [currency, setCurrency] = useState<Prefs['currency']>(prefs.currency)
  const trap = useFocusTrap<HTMLDivElement>(!!user && needsOnboarding)
  if (!user || !needsOnboarding) return null
  return (
    <div className="overlay" role="dialog" aria-modal="true" aria-label="Personalise ProductRez">
      <div className="card modal wide" ref={trap}>
        <div className="stack">
          <div>
            <span className="chip accent">30 seconds</span>
            <h2 style={{ marginTop: 10 }}>Let’s tune ProductRez to you</h2>
            <p className="muted" style={{ marginTop: 6 }}>We’ll score your resume against the right bar, pick the right template and show pay in your currency.</p>
          </div>
          <div className="stack" style={{ gap: 8 }}>
            <span className="label">Where are you in your PM journey?</span>
            {STAGES.map((s) => (
              <button key={s.id} className="onboard-opt" aria-pressed={stage === s.id} onClick={() => setStage(s.id)}>
                <b>{s.t}</b>
                <span className="muted" style={{ fontSize: '0.9rem' }}>{s.d}</span>
              </button>
            ))}
          </div>
          <div className="stack" style={{ gap: 8 }}>
            <span className="label">Which currency do you want pay shown in?</span>
            <div className="seg" role="group" aria-label="Currency">
              {(['INR', 'USD'] as const).map((c) => (
                <button key={c} aria-pressed={currency === c} onClick={() => setCurrency(c)}>
                  {c === 'INR' ? '₹ INR' : '$ USD'}
                </button>
              ))}
            </div>
            <span className="faint" style={{ fontSize: '0.85rem' }}>Optional. If you skip it, we read it from your resume. Change it any time in Account.</span>
          </div>
          <button className="btn lg block" onClick={() => { track('onboarding_completed', { stage, currency }); finishOnboarding({ stage, currency }) }}>
            Start
          </button>
          <button className="btn ghost block" onClick={() => { track('onboarding_completed', { stage: 'skipped', currency: null }); finishOnboarding({}) }}>
            Skip for now
          </button>
        </div>
      </div>
    </div>
  )
}
