import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Icon, type IconName } from './Icon'
import { useApp } from '../state/app'
import { formatMoney, priceOf, usePricing, type Pricing } from '../lib/pricing'
import { track, trackOnce } from '../lib/analytics'
import { useCheckout } from '../lib/useCheckout'
import type { Job } from '../lib/types'

// The paywall is where a free user decides. What it does, in order of how much it moves that decision:
//  1. Shows what they are missing, from real data: their own matched roles, live job counts, a real before/after bullet.
//     Concrete, personal proof beats any claim, and nothing here is invented (no made-up reviews or numbers).
//  2. One obvious action that opens checkout right here, with the price on the button. No detour via another page.
//  3. Real urgency only: the launch price and the seats actually left, from the same table checkout uses.
//  4. Risk taken away next to the button: pay once, never renews, money back within the refund window.
//  5. A cheaper way in (1 month) for people not ready for lifetime, kept visually secondary.

export type PaywallFeature = 'jobs' | 'job' | 'writer' | 'learn'

const COPY: Record<PaywallFeature, { title: string; body: (n: number | null) => string }> = {
  jobs: {
    title: 'Your matched roles are waiting.',
    body: (n) => `${n ? `${n.toLocaleString()} early PM roles are live right now` : 'Early PM roles are added twice a day'}, straight from company job boards and ranked against your resume. Pro shows you every one, with the apply link.`,
  },
  job: {
    title: 'This role is part of Pro.',
    body: () => 'See the full description, how well you match and what is missing from your resume, then apply on the company’s own site.',
  },
  writer: {
    title: 'Turn your score into a sharper resume.',
    body: () => 'Rewrite every weak bullet with the coach, pick one of 7 ATS-safe templates, and download a clean PDF in one click.',
  },
  learn: {
    title: 'Study what actually moves the needle.',
    body: () => 'Hand-picked videos, books, newsletters and tools for PMs, with guided paths so you always know what to read next.',
  },
}

const INCLUDES: { icon: IconName; text: string }[] = [
  { icon: 'briefcase', text: 'Every early PM role, ranked against your resume' },
  { icon: 'pen', text: 'Resume Writer with 7 ATS-safe templates' },
  { icon: 'sparkle', text: 'Bullet coach that never invents metrics' },
  { icon: 'book', text: 'The full learning library and guided paths' },
]

const pctOff = (p: Pricing) => (p.launch.active && p.prices.lifetime > 0 ? Math.round((1 - priceOf(p, 'lifetime') / p.prices.lifetime) * 100) : 0)

function Spinner() {
  return <svg className="btn-spin" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" /></svg>
}

/* ---------------------------------------------------------------- proof cards (real data only) */

type Proof = { key: string; node: React.ReactNode }

function JobProof({ job }: { job: Job }) {
  const hue = [...job.company].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7)
  const score = job.match?.score ?? null
  return (
    <>
      <div className="pf-row">
        <span className="pf-logo" style={{ ['--h' as string]: hue }} aria-hidden="true">{job.company.slice(0, 1).toUpperCase()}</span>
        <div className="pf-who"><b>{job.title}</b><span>{job.company}{job.location ? ` · ${job.location}` : ''}</span></div>
      </div>
      <div className="pf-foot">
        {score !== null && <span className={`pf-match ${score >= 70 ? 'hi' : ''}`}>{score}% match</span>}
        <span className="pf-lock"><Icon name="lock" size={11} /> Apply link in Pro</span>
      </div>
    </>
  )
}

function useProofs(feature: PaywallFeature, p: Pricing | null): Proof[] {
  const { api, user } = useApp()
  const [peek, setPeek] = useState<Job[]>([])
  const [counts, setCounts] = useState<{ US: number; IN: number; total: number } | null>(null)
  useEffect(() => {
    if (!api) return
    let live = true
    api.jobCounts().then((c) => { if (live) setCounts(c) }).catch(() => {})
    if (user) api.peekMatches().then((j) => { if (live) setPeek(j.slice(0, 3)) }).catch(() => {})
    return () => { live = false }
  }, [api, user?.id])

  const jobs: Proof[] = peek.map((j) => ({ key: `job-${j.id}`, node: <JobProof job={j} /> }))
  const live: Proof[] = counts && counts.total > 0 ? [{
    key: 'live',
    node: (
      <>
        <div className="pf-kicker"><span className="pf-dot" aria-hidden="true" /> Live right now</div>
        <div className="pf-big">{counts.total.toLocaleString()}</div>
        <div className="pf-sub">early PM roles · {counts.IN.toLocaleString()} India · {counts.US.toLocaleString()} US</div>
      </>
    ),
  }] : []
  const coach: Proof = {
    key: 'coach',
    node: (
      <>
        <div className="pf-kicker"><Icon name="sparkle" size={12} /> Bullet coach · example</div>
        <p className="pf-before">Worked on the checkout page and improved conversion.</p>
        <p className="pf-after">Redesigned checkout for <mark>[number]</mark> monthly buyers, lifting conversion by <mark>[x]%</mark> in one quarter.</p>
        <div className="pf-sub">You fill in your real numbers. It never makes them up.</div>
      </>
    ),
  }
  const templates: Proof = {
    key: 'tpl',
    node: (
      <>
        <div className="pf-paper" aria-hidden="true"><i /><i /><i className="s" /><i /><i className="s" /><i /></div>
        <div className="pf-who"><b>7 ATS-safe templates</b><span>Clean LaTeX PDF, one click</span></div>
      </>
    ),
  }
  const refund: Proof = {
    key: 'refund',
    node: (
      <>
        <div className="pf-kicker"><Icon name="check" size={12} strokeWidth={3} /> Risk-free</div>
        <div className="pf-who"><b>{p?.refundDays ?? 7}-day money-back</b><span>Not for you? Email us and get a full refund.</span></div>
      </>
    ),
  }
  const library: Proof = {
    key: 'lib',
    node: (
      <>
        <div className="pf-kicker"><Icon name="book" size={12} /> Learning library</div>
        <div className="pf-who"><b>Guided paths</b><span>Videos, books and newsletters, picked by PMs</span></div>
      </>
    ),
  }

  const lead = feature === 'writer' ? [coach, templates] : feature === 'learn' ? [library, coach] : [...live, ...jobs]
  const rest = [...live, ...jobs, coach, templates, library, refund].filter((x) => !lead.some((l) => l.key === x.key))
  return [...lead, ...rest].slice(0, 6)
}

/* ---------------------------------------------------------------- the paywall */

export function LockCard({ feature, compact = false }: { feature: PaywallFeature; compact?: boolean }) {
  const { api } = useApp()
  const p = usePricing(api)
  const { choose, intent, busy, resultView } = useCheckout(p, { surface: `paywall_${feature}` })
  const proofs = useProofs(feature, p)
  const [counts, setCounts] = useState<number | null>(null)
  useEffect(() => { if (feature === 'jobs' && api) api.jobCounts().then((c) => setCounts(c.total)).catch(() => {}) }, [api, feature])
  useEffect(() => { trackOnce(`paywall:${feature}`, 'paywall_viewed', { feature }) }, [feature])

  const copy = COPY[feature]
  const launch = !!p?.launch.active
  const taken = p ? Math.max(0, p.launch.seats - p.launch.remaining) : 0
  // a nearly empty meter undersells the offer: until a tenth of the seats are claimed, say who the price is for instead
  const showMeter = launch && !!p && p.launch.seats > 0 && taken / p.launch.seats >= 0.1
  const off = p ? pctOff(p) : 0
  const life = p ? formatMoney(priceOf(p, 'lifetime'), p.currency) : null
  const buy = (plan: 'lifetime' | 'month') => { track('paywall_cta_clicked', { feature, plan }); void choose(plan) }

  const left = proofs.filter((_, i) => i % 2 === 0)
  const right = proofs.filter((_, i) => i % 2 === 1)

  return (
    <section className={`pw ${compact ? 'compact' : ''}`} data-testid="paywall" aria-labelledby="pw-title">
      {resultView}
      <div className="pw-side l" aria-hidden="true">{left.map((x, i) => <div key={x.key} className="pf" style={{ ['--d' as string]: `${i * 1.7}s`, ['--r' as string]: `${i % 2 ? 1.2 : -1.4}deg` }}>{x.node}</div>)}</div>
      <div className="pw-side r" aria-hidden="true">{right.map((x, i) => <div key={x.key} className="pf" style={{ ['--d' as string]: `${0.8 + i * 1.9}s`, ['--r' as string]: `${i % 2 ? -1.1 : 1.5}deg` }}>{x.node}</div>)}</div>

      <div className="pw-card">
        <div className="pw-glow" aria-hidden="true" />
        {launch && p ? (
          <p className="pw-pill"><span className="pf-dot" aria-hidden="true" /><span>{showMeter ? <>Launch price · <b>{p.launch.remaining.toLocaleString()}</b> of {p.launch.seats.toLocaleString()} spots left</> : <>Launch price for the first <b>{p.launch.seats.toLocaleString()}</b> members</>}</span></p>
        ) : (
          <p className="pw-pill quiet"><Icon name="zap" size={13} /> ProductRez Pro</p>
        )}

        <h2 id="pw-title">{copy.title}</h2>
        <p className="pw-body">{copy.body(counts)}</p>

        {/* the reel: on small screens the proof cards scroll by above the price instead of floating at the sides */}
        <div className="pw-reel" aria-hidden="true"><div className="pw-reel-track">{[...proofs, ...proofs].map((x, i) => <div key={`${x.key}-${i}`} className="pf">{x.node}</div>)}</div></div>

        <div className="pw-price">
          <div className="pw-amt-row">
            {life ? <span className="pw-amt" data-testid="paywall-price">{life}</span> : <span className="pw-amt skel">&nbsp;</span>}
            {launch && p && <s className="pw-was">{formatMoney(p.prices.lifetime, p.currency)}</s>}
            {off > 0 && <span className="pw-off">{off}% off</span>}
          </div>
          <p className="pw-cap">Lifetime access · one payment, never renews</p>
          {showMeter && p && (
            <div className="pw-meter" role="meter" aria-valuemin={0} aria-valuemax={p.launch.seats} aria-valuenow={taken} aria-label="Launch spots claimed">
              <span style={{ width: `${p.launch.seats ? Math.max(3, Math.min(100, (taken / p.launch.seats) * 100)) : 0}%` }} />
            </div>
          )}
          {launch && p && <p className="pw-meter-note">{showMeter ? `${taken.toLocaleString()} of ${p.launch.seats.toLocaleString()} launch spots claimed. ` : ''}After that, lifetime is {formatMoney(p.prices.lifetime, p.currency)}.</p>}
        </div>


        <button
          className="btn lg block pw-cta"
          disabled={!p || busy !== null}
          aria-busy={busy === 'lifetime'}
          onPointerEnter={() => intent('lifetime')} onPointerDown={() => intent('lifetime')} onFocus={() => intent('lifetime')}
          onClick={() => buy('lifetime')}
          data-testid="paywall-buy"
        >
          {busy === 'lifetime' ? <><Spinner />Opening checkout</> : <>Get lifetime access{life ? ` · ${life}` : ''} <Icon name="arrow" size={18} /></>}
        </button>
        {p && (
          <p className="pw-alt">
            Not ready for lifetime?{' '}
            <button type="button" className="link-btn" disabled={busy !== null} onPointerEnter={() => intent('month')} onFocus={() => intent('month')} onClick={() => buy('month')}>
              {busy === 'month' ? 'Opening…' : `Try 1 month for ${formatMoney(priceOf(p, 'month'), p.currency)}`}
            </button>
            <span aria-hidden="true"> · </span>
            <Link to="/pricing" onClick={() => track('paywall_cta_clicked', { feature, plan: 'compare' })}>All plans</Link>
          </p>
        )}
        <ul className="pw-trust">
          <li><Icon name="lock" size={12} /> Secure checkout</li>
          <li>{p?.refundDays ?? 7}-day money-back</li>
          <li>{p?.currency === 'INR' ? 'UPI & cards · GST included' : 'Cards · taxes included'}</li>
        </ul>
        {!compact && (
          <ul className="pw-incl">
            {INCLUDES.map((f) => <li key={f.text}><span><Icon name={f.icon} size={16} /></span>{f.text}</li>)}
          </ul>
        )}
      </div>
    </section>
  )
}

export function AuthPrompt({ onSignIn, title, body }: { onSignIn: () => void; title: string; body: string }) {
  return (
    <div className="card lock-card" style={{ background: 'var(--card)' }}>
      <div className="lock-ico" style={{ background: 'var(--lilac)' }}>
        <Icon name="user" size={28} />
      </div>
      <h2>{title}</h2>
      <p className="muted" style={{ maxWidth: '48ch' }}>
        {body}
      </p>
      <button className="btn lg" onClick={onSignIn}>
        Sign in free <Icon name="arrow" size={18} />
      </button>
    </div>
  )
}
