import { useEffect } from 'react'
import { Link } from 'react-router-dom'
import { PLANS } from '../data/plans'
import { Icon } from '../components/Icon'
import { useApp } from '../state/app'
import type { PlanId } from '../lib/types'
import { formatMoney, priceOf, sixMonthSaving, usePricing, type Pricing as PricingT } from '../lib/pricing'
import { trackOnce } from '../lib/analytics'
import { useCheckout } from '../lib/useCheckout'

// The pricing page says three things and gets out of the way: what Pro gives you, what each length costs, and that you
// pay once. Copy is kept to what helps someone choose; the legal detail lives in the Terms.

const INCLUDED: { icon: string; title: string; line: string }[] = [
  { icon: 'pen', title: 'Resume Writer', line: '7 ATS-safe templates and a one-click PDF' },
  { icon: 'sparkle', title: 'Bullet coach', line: 'Sharper bullets that never invent metrics' },
  { icon: 'briefcase', title: 'Matched jobs', line: 'Early PM roles, ranked against your resume' },
  { icon: 'book', title: 'Learning library', line: 'Hand-picked videos, books and paths' },
]

const longDate = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' })

function Spinner() {
  return <svg className="btn-spin" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" /></svg>
}

export function PriceCards({ p, onChoose, onIntent, busy, active = false, lifetime = false }: { p: PricingT | null; onChoose: (id: PlanId) => void; onIntent?: (id: PlanId) => void; busy: PlanId | null; active?: boolean; lifetime?: boolean }) {
  return (
    <div className="plans" role="list">
      {PLANS.map((plan) => {
        const amount = p ? priceOf(p, plan.id) : null
        const best = plan.id === 'lifetime'
        const launch = best && !!p?.launch.active
        const chip = best ? (launch ? 'Launch price' : 'Best value') : plan.id === 'six_months' && p ? `Save ${sixMonthSaving(p)}%` : null
        const caption = plan.id === 'month'
          ? '30 days of Pro'
          : plan.id === 'six_months'
            ? (p ? `About ${formatMoney(Math.round(p.prices.six_months / 6 / 10) * 10, p.currency)} a month` : ' ')
            : 'Pay once, keep it for good'
        const label = lifetime
          ? (best ? 'You have lifetime access' : 'Included in lifetime')
          : active
            ? (best ? 'Upgrade to lifetime' : `Add ${plan.name}`)
            : `Choose ${plan.name.toLowerCase()}`
        const taken = launch && p ? Math.max(0, p.launch.seats - p.launch.remaining) : 0
        return (
          <article key={plan.id} role="listitem" className={`tier-card ${best ? 'is-best' : ''}`} data-testid={`plan-${plan.id}`}>
            <header className="plan-top">
              <h3>{plan.name}</h3>
              {chip && <span className={`plan-chip ${best ? 'hot' : ''}`}>{chip}</span>}
            </header>
            <div className="plan-price">
              {amount !== null ? <span className="plan-amt" data-testid={`price-${plan.id}`}>{formatMoney(amount, p!.currency)}</span> : <span className="plan-amt skel">&nbsp;</span>}
              {launch && p && <s className="plan-was" aria-label={`Regular price ${formatMoney(p.prices.lifetime, p.currency)}`}>{formatMoney(p.prices.lifetime, p.currency)}</s>}
            </div>
            <p className="plan-cap">{caption}</p>
            {launch && p && (
              <div className="plan-seats" data-testid="launch-bar">
                <div className="plan-meter" role="meter" aria-valuemin={0} aria-valuemax={p.launch.seats} aria-valuenow={taken} aria-label="Launch spots taken">
                  <span style={{ width: `${p.launch.seats ? Math.max(2, Math.min(100, (taken / p.launch.seats) * 100)) : 0}%` }} />
                </div>
                <span>{p.launch.remaining.toLocaleString()} of {p.launch.seats.toLocaleString()} launch spots left</span>
              </div>
            )}
            <button className={`btn lg block ${best ? '' : 'ghost'}`} onClick={() => onChoose(plan.id)} onPointerEnter={() => onIntent?.(plan.id)} onPointerDown={() => onIntent?.(plan.id)} onFocus={() => onIntent?.(plan.id)} disabled={!p || busy !== null || lifetime} aria-busy={busy === plan.id} data-testid={`buy-${plan.id}`}>
              {busy === plan.id ? <><Spinner />Opening checkout</> : label}
            </button>
          </article>
        )
      })}
    </div>
  )
}

export default function Pricing() {
  const { ent, api } = useApp()
  const p = usePricing(api)
  const { choose, intent, busy, resultView } = useCheckout(p, { surface: 'pricing', handleReturn: true })
  useEffect(() => {
    if (!p) return
    trackOnce('pricing_viewed', 'pricing_viewed', { currency: p.currency, launch_active: p.launch.active, launch_remaining: p.launch.remaining, has_plan: ent.active, plan: ent.active ? ent.plan ?? null : null })
  }, [p, ent.active, ent.plan])

  const lifetime = ent.active && ent.plan === 'lifetime'
  const sub = lifetime
    ? 'You have lifetime access. Everything in Pro is yours, including what we build next.'
    : ent.active && ent.expiresAt
      ? `Your Pro plan runs until ${longDate(ent.expiresAt)}. Any plan you add starts after that.`
      : 'Pay for as long as you need it. No subscription, no renewals.'

  return (
    <div className="page pricing">
      <header className="pricing-hero">
        <p className="pricing-eyebrow">ProductRez Pro</p>
        <h1>One payment.<br /><span>Your whole job search.</span></h1>
        <p className="pricing-sub">{sub}</p>
      </header>

      {resultView}

      <PriceCards p={p} onChoose={choose} onIntent={intent} busy={busy} active={ent.active} lifetime={lifetime} />

      <ul className="pricing-trust" data-testid="price-facts">
        <li>{p?.currency === 'INR' ? 'GST included' : 'Taxes included'}</li>
        <li>{p?.refundDays ?? 7}-day money-back guarantee</li>
        <li>Never auto-renews</li>
      </ul>

      <section className="pricing-incl" aria-labelledby="incl-h">
        <h2 id="incl-h">Every plan includes</h2>
        <ul>
          {INCLUDED.map((f) => (
            <li key={f.title}>
              <span className="incl-ico"><Icon name={f.icon} size={18} /></span>
              <b>{f.title}</b>
              <span>{f.line}</span>
            </li>
          ))}
        </ul>
      </section>

      <p className="pricing-fine">
        Payments are handled by Dodo Payments, our merchant of record. Prices are set by your region. <Link to="/terms">Terms</Link>
      </p>
    </div>
  )
}
