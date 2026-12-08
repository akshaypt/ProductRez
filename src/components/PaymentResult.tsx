import { useEffect, useMemo, useRef } from 'react'
import { Icon } from './Icon'
import { Loader } from './Loader'

// What the customer sees from "Pay" until they're using what they bought.
//   confirming: we are checking with Dodo/the bank (a few seconds; never claim success before the server says so)
//   success:    one short celebration (~1s), what was paid, what is now unlocked, and the obvious next step
//   delayed:    the bank is slow; nothing is lost, access appears on its own once it clears
// Motion follows the usual rules for success moments: immediate feedback, under ~1.2s, a single focal point (the check),
// no auto-redirect, and none of it when the visitor asks for reduced motion.

export type PaymentPhase = 'confirming' | 'success' | 'delayed'

const fmtDate = (iso: string) => { try { return new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) } catch { return iso } }

const CONFETTI = ['#fc8019', '#ffb84d', '#3ddc97', '#8fa8ff', '#ffffff', '#fc8019']

export function PaymentResult({ phase, extended = false, lifetime = false, until, planLabel, amount, email, unlocked, onPrimary, onSecondary, onRetry, onClose }: {
  phase: PaymentPhase
  /** Bought more time on a plan they already had. */
  extended?: boolean
  /** Bought lifetime access. */
  lifetime?: boolean
  /** When Pro ends (ISO), for time-limited plans. */
  until?: string | null
  planLabel?: string
  amount?: string | null
  email?: string
  unlocked: string[]
  onPrimary: () => void
  onSecondary: () => void
  onRetry: () => void
  onClose: () => void
}) {
  const primary = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (phase === 'success') {
      primary.current?.focus()
      try { navigator.vibrate?.(18) } catch { /* not supported */ }
    }
  }, [phase])
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape' && phase !== 'confirming') onClose() }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [phase, onClose])
  // fixed per mount so the burst doesn't reshuffle on re-render
  const bits = useMemo(() => Array.from({ length: 26 }, (_, i) => ({
    a: (360 / 26) * i + (i % 3) * 7,
    d: 70 + ((i * 37) % 60),
    c: CONFETTI[i % CONFETTI.length],
    r: (i * 53) % 360,
    s: i % 4 === 0 ? 9 : 6,
  })), [])

  return (
    <div className="pay-result-backdrop" role="presentation">
      <div className={`pay-result ${phase}`} role="dialog" aria-modal="true" aria-labelledby="pay-result-title" aria-describedby="pay-result-desc">
        <div className="pr-badge" aria-hidden="true">
          {phase === 'confirming' && <Loader size="xl" />}
          {phase === 'delayed' && <span className="pr-clock"><Icon name="clock" size={30} /></span>}
          {phase === 'success' && (
            <>
              <div className="pr-burst">{bits.map((b, i) => <i key={i} style={{ ['--a' as string]: `${b.a}deg`, ['--d' as string]: `${b.d}px`, ['--c' as string]: b.c, ['--r' as string]: `${b.r}deg`, ['--s' as string]: `${b.s}px` }} />)}</div>
              <svg className="pr-check" viewBox="0 0 64 64"><circle className="pr-ring" cx="32" cy="32" r="28" /><path className="pr-tick" d="M20 33.5l8 8 16-17" /></svg>
            </>
          )}
        </div>

        <div aria-live="polite">
          {phase === 'confirming' && (
            <>
              <h2 id="pay-result-title">Confirming your payment</h2>
              <p id="pay-result-desc" className="pr-sub">Checking with the bank. This usually takes a few seconds, so please keep this page open.</p>
            </>
          )}
          {phase === 'delayed' && (
            <>
              <h2 id="pay-result-title">Your payment is still being confirmed</h2>
              <p id="pay-result-desc" className="pr-sub">Some banks take a minute or two. You don’t need to pay again: your plan unlocks on its own as soon as the bank confirms, and you’ll get a receipt by email.</p>
            </>
          )}
          {phase === 'success' && (
            <>
              <p className="pr-eyebrow">Payment confirmed</p>
              <h2 id="pay-result-title">{lifetime ? 'You’re a Pro member for life.' : extended ? 'Your Pro plan is extended.' : 'You’re now a Pro member.'}</h2>
              <p id="pay-result-desc" className="pr-sub">
                <b>{planLabel ?? 'Pro'}</b>{amount ? <> · {amount} paid</> : null}
                {until ? <><br />Pro is active until <b>{fmtDate(until)}</b>.</> : null}
                {email ? <><br />Receipt sent to {email}.</> : null}
              </p>
              <ul className="pr-unlocked" aria-label="Now unlocked">
                {unlocked.map((u, i) => <li key={u} style={{ ['--i' as string]: i }}><Icon name="check" size={15} strokeWidth={3} />{u}</li>)}
              </ul>
            </>
          )}
        </div>

        {phase === 'success' && (
          <div className="pr-actions">
            <button ref={primary} className="btn lg block" onClick={onPrimary}>Open the Builder <Icon name="arrow" size={18} /></button>
            <button className="btn ghost lg block" onClick={onSecondary}>View my plan</button>
          </div>
        )}
        {phase === 'delayed' && (
          <div className="pr-actions">
            <button className="btn lg block" onClick={onRetry}>Check again</button>
            <button className="btn ghost lg block" onClick={onClose}>Close</button>
          </div>
        )}
      </div>
    </div>
  )
}
