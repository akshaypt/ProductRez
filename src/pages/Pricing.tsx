import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { PLANS, planName } from '../data/plans'
import { PaymentResult, type PaymentPhase } from '../components/PaymentResult'
import { Icon } from '../components/Icon'
import { useApp } from '../state/app'
import { ApiError, type CheckoutSession, type CheckoutStatus, type PlanId } from '../lib/types'
import { formatMoney, loadPricing, priceOf, sixMonthSaving, usePricing, type Pricing as PricingT } from '../lib/pricing'
import { openCheckout, preloadCheckout } from '../lib/checkout'
import { track, trackOnce } from '../lib/analytics'

// The pricing page says three things and gets out of the way: what Pro gives you, what each length costs, and that you
// pay once. Copy is kept to what helps someone choose; the legal detail lives in the Terms.

const INCLUDED: { icon: string; title: string; line: string }[] = [
  { icon: 'pen', title: 'Resume Writer', line: '7 ATS-safe templates and a one-click PDF' },
  { icon: 'sparkle', title: 'Bullet coach', line: 'Sharper bullets that never invent metrics' },
  { icon: 'briefcase', title: 'Matched jobs', line: 'Early PM roles, ranked against your resume' },
  { icon: 'book', title: 'Learning library', line: 'Hand-picked videos, books and paths' },
]

const UNLOCKED = ['The Resume Writer and bullet coach', 'Matched PM jobs, ranked against your resume', 'The full learning library']

const NOT_CHARGED = 'The payment didn’t go through. You haven’t been charged.'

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
  const { user, ent, api, openAuth, refresh, toast } = useApp()
  const nav = useNavigate()
  const p = usePricing(api)
  const [busy, setBusy] = useState<PlanId | null>(null)
  const [result, setResult] = useState<{ phase: PaymentPhase; extended?: boolean; planLabel?: string; amount?: string | null; retry?: () => void } | null>(null)
  const confirming = result?.phase === 'confirming'

  // get the slow parts out of the way while the visitor reads: wake the checkout function, fetch Dodo's script, open the connection
  const warmed = useRef(false)
  // A checkout session is created as soon as someone points at, focuses or touches a plan, so the slow part (our server
  // asking Dodo for a session) is mostly done by the time they click. Each session is used once and kept for 10 minutes.
  const primed = useRef(new Map<PlanId, { at: number; session: Promise<CheckoutSession | null> }>())
  const sessionFor = (id: PlanId): Promise<CheckoutSession | null> => {
    const hit = primed.current.get(id)
    if (hit && Date.now() - hit.at < 10 * 60_000) return hit.session
    const session = api!.startCheckout(id, p!.geoToken, { amount: priceOf(p!, id), currency: p!.currency })
    session.catch(() => primed.current.delete(id))
    primed.current.set(id, { at: Date.now(), session })
    return session
  }
  const intent = (id: PlanId) => {
    if (!api || !p || !user || busy || !p.paymentsEnabled || (ent.active && ent.plan === 'lifetime')) return
    void sessionFor(id).catch(() => {})
  }
  useEffect(() => { primed.current.clear() }, [p?.currency, p?.prices.lifetime, p?.launch.active, user?.id])

  // the checkout in progress, for analytics: which plan and when it started
  const attempt = useRef<{ plan: PlanId; t0: number; shownAt: number } | null>(null)
  useEffect(() => {
    if (!p) return
    trackOnce('pricing_viewed', 'pricing_viewed', { currency: p.currency, launch_active: p.launch.active, launch_remaining: p.launch.remaining, has_plan: ent.active, plan: ent.active ? ent.plan ?? null : null })
  }, [p, ent.active, ent.plan])
  useEffect(() => {
    if (!p || !api || !user || warmed.current || !p.paymentsEnabled) return
    warmed.current = true
    api.warmCheckout()
    preloadCheckout(p.testMode)
  }, [p, api, user])

  /** Shows the celebration with what was actually recorded (plan and amount come from our database, not the page). */
  const celebrate = async () => {
    if (!api) return
    await refresh()
    void loadPricing(api, true)
    const last = await api.getLastPayment().catch(() => null)
    const a = attempt.current
    track('payment_succeeded', { plan: last?.plan ?? a?.plan ?? 'unknown', amount: last ? last.amountPaise / 100 : null, currency: last?.currency ?? null, seconds_to_confirm: a ? Math.round((Date.now() - a.t0) / 1000) : null, is_extension: ent.active })
    attempt.current = null
    setResult({ phase: 'success', extended: ent.active, planLabel: last ? planName(last.plan) : undefined, amount: last ? formatMoney(last.amountPaise, last.currency) : null })
  }

  /**
   * Keeps asking the server (which asks Dodo) until the payment is paid or clearly failed. UPI and some banks take
   * a little while; after ~90s we stop spinning and say so honestly, and the webhook finishes the job in the background.
   */
  const confirmUntilDone = async (check: () => Promise<CheckoutStatus>) => {
    setResult({ phase: 'confirming' })
    track('payment_confirming', { plan: attempt.current?.plan ?? 'unknown' })
    const until = Date.now() + 90_000
    while (Date.now() < until) {
      let s: CheckoutStatus = 'pending'
      try { s = await check() } catch { /* network blip: try again */ }
      if (s === 'paid') return celebrate()
      if (s === 'failed') { setResult(null); failed('declined'); return }
      await new Promise((r) => setTimeout(r, 2500))
    }
    track('payment_delayed', { plan: attempt.current?.plan ?? 'unknown' })
    setResult({ phase: 'delayed', retry: () => void confirmUntilDone(check) })
  }
  const failed = (reason: string) => {
    track('payment_failed', { plan: attempt.current?.plan ?? 'unknown', reason })
    attempt.current = null
    toast(NOT_CHARGED, 'err')
  }
  const byPayment = (paymentId: string) => async (): Promise<CheckoutStatus> => ((await api!.confirmCheckout(paymentId)) ? 'paid' : 'pending')

  // The hosted-page fallback sends the customer back as /pricing?checkout=return&payment_id=…&status=…
  const [params, setParams] = useSearchParams()
  const returned = useRef(false)
  useEffect(() => {
    const c = params.get('checkout')
    if (returned.current || !c || !api || !user) return
    returned.current = true
    const paymentId = params.get('payment_id')
    const status = params.get('status')
    setParams({}, { replace: true })
    if (c === 'cancel') { track('checkout_closed', { plan: 'unknown', attempted: false, seconds_open: 0 }); return } // they chose to leave checkout: nothing to say
    if (status && status !== 'succeeded' && status !== 'processing') { failed(status); return }
    if (!paymentId) { void refresh(); return }
    void confirmUntilDone(byPayment(paymentId))
  }, [api, user, params])

  const choose = async (id: PlanId) => {
    if (!api || !p) return
    if (!user) return openAuth('Sign in to choose a plan. Resume scoring stays free.')
    setBusy(id)
    const t0 = Date.now()
    attempt.current = { plan: id, t0, shownAt: t0 }
    track('plan_selected', { plan: id, tier: ent.active ? 'extension' : 'new', amount: priceOf(p, id) / 100, currency: p.currency, is_extension: ent.active })
    try {
      const session = await sessionFor(id)
      primed.current.delete(id) // a session is opened once; the next click gets a fresh one
      if (!session) { // demo build: no payment step
        return void (await celebrate())
      }
      const out = await openCheckout(session.url, session.testMode, () => api.confirmSession(session.sessionId), (mode) => {
        if (attempt.current) attempt.current.shownAt = Date.now()
        track('checkout_opened', { plan: id, amount: priceOf(p, id) / 100, currency: p.currency, open_ms: Date.now() - t0, mode })
      })
      if (out.kind === 'navigated') return
      if (out.kind === 'paid') return void (await celebrate())
      if (out.kind === 'returned') {
        if (out.status && out.status !== 'succeeded' && out.status !== 'processing') { failed(out.status); return }
        return void (await confirmUntilDone(out.paymentId ? byPayment(out.paymentId) : () => api.confirmSession(session.sessionId)))
      }
      // closed: Dodo sometimes closes its window right after a successful payment, so ask before deciding anything
      const now = await api.confirmSession(session.sessionId).catch(() => 'pending' as CheckoutStatus)
      if (now === 'paid') return void (await celebrate())
      if (now === 'failed') { failed('declined'); return }
      if (out.attempted || now === 'pending') return void (await confirmUntilDone(() => api.confirmSession(session.sessionId)))
      // closed before paying: that was their choice, so the page simply stays as it was
      track('checkout_closed', { plan: id, attempted: false, seconds_open: Math.round((Date.now() - (attempt.current?.shownAt ?? t0)) / 1000) })
      attempt.current = null
    } catch (e) {
      const code = e instanceof ApiError ? e.code : null
      track('checkout_failed', { plan: id, reason: code ?? 'error' })
      attempt.current = null
      if (code === 'price_changed') {
        const np = await loadPricing(api, true)
        toast(p.launch.active && !np.launch.active
          ? `Launch spots just sold out. Lifetime is now ${formatMoney(np.prices.lifetime, np.currency)}. You haven’t been charged.`
          : 'Prices were just updated. Please review them and try again.', 'err')
      } else if (code === 'already_lifetime') { toast('You already have lifetime access.'); await refresh() }
      else if (code === 'payments_not_configured') toast('Checkout is paused for a moment. Please try again shortly.', 'err')
      else if (code === 'geo_required') toast('We couldn’t confirm your region. Refresh the page and try again.', 'err')
      else toast('Checkout couldn’t open. Please try again.', 'err')
    } finally {
      setBusy(null)
    }
  }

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

      {result && (
        <PaymentResult
          phase={result.phase}
          extended={result.extended}
          planLabel={result.planLabel}
          amount={result.amount}
          email={user?.email}
          unlocked={UNLOCKED}
          onPrimary={() => { track('payment_success_cta_clicked', { cta: 'writer' }); setResult(null); nav('/writer') }}
          onSecondary={() => { track('payment_success_cta_clicked', { cta: 'plan' }); setResult(null); nav('/account') }}
          onRetry={() => result.retry?.()}
          onClose={() => setResult(null)}
        />
      )}

      <PriceCards p={p} onChoose={choose} onIntent={intent} busy={confirming ? 'month' : busy} active={ent.active} lifetime={lifetime} />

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
