import { useEffect, type ReactNode } from 'react'
import { ArrowCounterClockwise, CalendarCheck, CaretDown, Check, Receipt, ShieldCheck, Sparkle } from '@phosphor-icons/react'
import { Link } from 'react-router-dom'
import { PLANS } from '../data/plans'
import { NavIcon } from '../components/NavIcon'
import { CONTACT_EMAIL } from '../data/site'
import { useApp } from '../state/app'
import type { PlanId } from '../lib/types'
import { formatMoney, priceOf, sixMonthSaving, usePricing, type Pricing as PricingT } from '../lib/pricing'
import { trackOnce } from '../lib/analytics'
import { PageLoader } from '../components/Loader'
import { useCheckout } from '../lib/useCheckout'
import { Loader } from '../components/Loader'

// The pricing page is where someone decides to pay, so it leads with the one plan worth buying and takes the risk away.
//  Lifetime is the hero card: price, real launch seats, one button, and everything Pro includes.
//  The two shorter plans sit beside it as quieter rows. Under them, the guarantees and four plain answers.
// Every number is real (prices, seats, the refund window); nothing is invented.

const INCLUDED: { icon: ReactNode; title: string; line: string }[] = [
  { icon: <NavIcon name="builder" size={18} weight="bold" />, title: 'Resume Builder', line: '7 ATS-safe templates, one-click PDF' },
  { icon: <Sparkle size={18} weight="bold" />, title: 'Bullet coach', line: 'Sharper bullets, never invented numbers' },
  { icon: <NavIcon name="jobs" size={18} weight="bold" />, title: 'Early Access Jobs', line: 'Fresh PM roles, ranked for your resume' },
  { icon: <NavIcon name="library" size={18} weight="bold" />, title: 'Learning library', line: 'Hand-picked videos, books and paths' },
]

const longDate = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' })


type CardProps = { p: PricingT | null; onChoose: (id: PlanId) => void; onIntent?: (id: PlanId) => void; busy: PlanId | null; active?: boolean; lifetime?: boolean }

export function PriceCards({ p, onChoose, onIntent, busy, active = false, lifetime = false }: CardProps) {
  const label = (id: PlanId) => {
    const best = id === 'lifetime'
    if (lifetime) return best ? 'You have lifetime access' : 'Included in lifetime'
    if (active) return best ? 'Upgrade to lifetime' : `Add ${PLANS.find((x) => x.id === id)!.name}`
    return best ? 'Get lifetime access' : `Choose ${PLANS.find((x) => x.id === id)!.name.toLowerCase()}`
  }
  const btn = (id: PlanId, cls: string) => (
    <button className={cls} onClick={() => onChoose(id)} onPointerEnter={() => onIntent?.(id)} onPointerDown={() => onIntent?.(id)} onFocus={() => onIntent?.(id)} disabled={!p || busy !== null || lifetime} aria-busy={busy === id} data-testid={`buy-${id}`}>
      {busy === id ? <><Loader size="xs" tone="current" />Opening checkout</> : label(id)}
    </button>
  )
  const amt = (id: PlanId) => (p ? <span className="pc-amt" data-testid={`price-${id}`}>{formatMoney(priceOf(p, id), p.currency)}</span> : <span className="pc-amt skel">&nbsp;</span>)

  const launch = !!p?.launch.active
  const life = p ? priceOf(p, 'lifetime') : 0
  const off = p && launch ? Math.round((1 - life / p.prices.lifetime) * 100) : 0
  const months = p ? Math.floor(life / p.prices.month) + 1 : 0
  const taken = launch && p ? Math.max(0, p.launch.seats - p.launch.remaining) : 0

  return (
    <div className="pc-grid" role="list">
      <article role="listitem" className="pc-hero-card" data-testid="plan-lifetime">
        <div className="pc-main">
          <header className="pc-top">
            <h2>Lifetime</h2>
            {p ? <span className="pc-chip hot">{launch ? 'Launch price' : 'Best value'}</span> : <span className="pc-chip skel" aria-hidden="true">Launch price</span>}
          </header>
          <div className="pc-price">
            {amt('lifetime')}
            {launch && p && <s className="pc-was" aria-label={`Regular price ${formatMoney(p.prices.lifetime, p.currency)}`}>{formatMoney(p.prices.lifetime, p.currency)}</s>}
            {off > 0 && <span className="pc-off">{off}% off</span>}
          </div>
          <p className="pc-cap">Pro is yours for good, including everything we add next.</p>
          {/* Until prices arrive, hold the space the launch lines will take, so the card does not grow under the reader */}
          {!p && <><p className="pc-math skel" aria-hidden="true">&nbsp;</p><div className="pc-seats skel" aria-hidden="true"><span>&nbsp;</span></div></>}
          {p && months > 1 && months < 12 && <p className="pc-math"><Check size={14} weight="bold" />Less than {months} months of the monthly plan</p>}
          {launch && p && (
            <div className="pc-seats" data-testid="launch-bar">
              <div className="pc-meter" role="meter" aria-valuemin={0} aria-valuemax={p.launch.seats} aria-valuenow={taken} aria-label="Launch spots taken">
                <span style={{ width: `${p.launch.seats ? Math.max(2, Math.min(100, (taken / p.launch.seats) * 100)) : 0}%` }} />
              </div>
              <span><b>{p.launch.remaining.toLocaleString()}</b> of {p.launch.seats.toLocaleString()} launch spots left</span>
            </div>
          )}
          {btn('lifetime', 'btn lg block pc-cta')}
        </div>
        <div className="pc-incl">
          <p className="pc-kick">Everything in Pro</p>
          <ul>
            {INCLUDED.map((f) => (
              <li key={f.title}><span className="pc-ico">{f.icon}</span><span><b>{f.title}</b><small>{f.line}</small></span></li>
            ))}
          </ul>
        </div>
      </article>

      <div className="pc-side">
        {PLANS.filter((x) => x.id !== 'lifetime').map((plan) => {
          const six = plan.id === 'six_months'
          return (
            <article key={plan.id} role="listitem" className="pc-row" data-testid={`plan-${plan.id}`}>
              <header className="pc-top">
                <h2>{plan.name}</h2>
                {six && p && <span className="pc-chip">Save {sixMonthSaving(p)}%</span>}
              </header>
              <div className="pc-price sm">{amt(plan.id)}</div>
              <p className="pc-cap">{six ? (p ? `About ${formatMoney(p.currency === 'INR' ? Math.floor(p.prices.six_months / 600) * 100 : Math.round(p.prices.six_months / 6 / 10) * 10, p.currency)} a month, all of Pro` : ' ') : 'All of Pro for 30 days'}</p>
              {btn(plan.id, 'btn ghost block')}
            </article>
          )
        })}
      </div>
    </div>
  )
}

export default function Pricing() {
  const { api, ready, shown } = useApp()
  // The plan remembered from the last visit draws the page at once: a Pro member never sees "Get lifetime access" first.
  const ent = shown?.ent ?? { active: false, plan: 'none' as const, expiresAt: null }
  const p = usePricing(api)
  const { choose, intent, busy } = useCheckout(p, { surface: 'pricing', handleReturn: true })
  useEffect(() => {
    if (!p || !ready) return
    trackOnce('pricing_viewed', 'pricing_viewed', { currency: p.currency, launch_active: p.launch.active, launch_remaining: p.launch.remaining, has_plan: ent.active, plan: ent.active ? ent.plan ?? null : null })
  }, [p, ready, ent.active, ent.plan])

  const lifetime = ent.active && ent.plan === 'lifetime'
  const sub = lifetime
    ? 'You have lifetime access. Everything in Pro is yours, including what we build next.'
    : ent.active && ent.expiresAt
      ? `Your Pro plan runs until ${longDate(ent.expiresAt)}. Any plan you add starts after that.`
      : null
  const days = p?.refundDays ?? 7
  if (!shown) return <div className="page"><PageLoader /></div>
  const inr = p?.currency === 'INR'

  const trust: [ReactNode, string, string][] = [
    [<ArrowCounterClockwise size={20} weight="bold" />, `${days}-day money-back`, 'Full refund, no questions asked'],
    [<CalendarCheck size={20} weight="bold" />, 'Never auto-renews', 'You are never charged again'],
    [<ShieldCheck size={20} weight="bold" />, 'Secure checkout', inr ? 'UPI and cards, via Dodo Payments' : 'All major cards, via Dodo Payments'],
    [<Receipt size={20} weight="bold" />, inr ? 'GST included' : 'Taxes included', 'The price you see is what you pay'],
  ]
  const faq: [string, ReactNode][] = [
    ['Is this a subscription?', 'No. Every plan is a single payment and nothing renews. When a 1 or 6 month plan ends, your account goes back to free. Buying again while a plan is active adds time.'],
    ['What if it isn’t right for me?', <>Email <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a> within {days} days of buying and we refund the full amount. No questions asked.</>],
    ['Does lifetime include new features?', 'Yes. Everything we add to Pro is included, with no extra charge.'],
    ['How do I pay?', `${inr ? 'UPI or any major card' : 'Any major card'}. Payments are handled by Dodo Payments, our merchant of record, so we never see your card${inr ? ' or UPI' : ''} details.`],
  ]

  return (
    <div className="page pricing">
      <header className="pc-head">
        <p className="pricing-eyebrow">ProductRez Pro</p>
        <h1>One payment. <span>Your whole job search.</span></h1>
        {sub && <p className="pricing-sub">{sub}</p>}
      </header>

      <PriceCards p={p} onChoose={choose} onIntent={intent} busy={busy} active={ent.active} lifetime={lifetime} />

      <ul className="pc-trust" data-testid="price-facts">
        {trust.map(([ic, t, d]) => <li key={t}><span className="pc-tico">{ic}</span><span><b>{t}</b><small>{d}</small></span></li>)}
      </ul>

      <section className="pc-faq" aria-labelledby="faq-h">
        <h2 id="faq-h">Questions</h2>
        <div className="pc-faq-list">
          {faq.map(([q, a]) => <details key={q}><summary>{q}<CaretDown size={16} weight="bold" aria-hidden="true" /></summary><p>{a}</p></details>)}
        </div>
      </section>

      <p className="pricing-fine">Prices are set by your region. <Link to="/terms">Terms</Link></p>
    </div>
  )
}
