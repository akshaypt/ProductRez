import { useEffect, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { PAID_FEATURES, PLANS, planName } from '../data/plans'
import { PaymentResult, type PaymentPhase } from '../components/PaymentResult'
import { Icon } from '../components/Icon'
import { useApp } from '../state/app'
import { ApiError, type CheckoutStatus, type PlanId } from '../lib/types'

const UNLOCKED = ['The Writer, with 7 ATS-safe templates and the bullet coach', 'Early Access PM jobs, matched to your resume', 'The full learning library and paths']
import { formatMoney, loadPricing, priceOf, sixMonthSaving, usePricing, type Pricing as PricingT } from '../lib/pricing'
import { openCheckout } from '../lib/checkout'

/** Honest launch offer: a real seat count from the server, no timers, and the regular price it returns to. */
function LaunchBar({ p }: { p: PricingT }) {
  if (!p.launch.active) return null
  const { seats, remaining } = p.launch
  const taken = Math.max(0, seats - remaining)
  return (
    <div className="launch-bar" data-testid="launch-bar">
      <div className="launch-copy">
        <b>Launch price: Lifetime for {formatMoney(p.prices.lifetime_launch, p.currency)}</b>
        <span className="muted"> for the first {seats.toLocaleString()} members. After that it is {formatMoney(p.prices.lifetime, p.currency)}.</span>
      </div>
      <div className="launch-meter" role="meter" aria-valuemin={0} aria-valuemax={seats} aria-valuenow={taken} aria-label="Launch spots taken">
        <span style={{ width: `${seats ? Math.min(100, (taken / seats) * 100) : 0}%` }} />
      </div>
      <span className="launch-left">{remaining.toLocaleString()} of {seats.toLocaleString()} left</span>
    </div>
  )
}

export function PriceCards({ p, onChoose, busy, active = false, lifetime = false }: { p: PricingT | null; onChoose: (id: PlanId) => void; busy: PlanId | null; active?: boolean; lifetime?: boolean }) {
  return (
    <div className="price-grid">
      {PLANS.map((plan) => {
        const amount = p ? priceOf(p, plan.id) : null
        const launch = plan.id === 'lifetime' && !!p?.launch.active
        const badge = plan.id === 'lifetime' ? (launch ? 'Launch price' : 'Best value') : plan.id === 'six_months' && p ? `Save ${sixMonthSaving(p)}%` : null
        const sub = plan.id === 'lifetime'
          ? 'Pay once, use forever'
          : plan.id === 'six_months' && p
            ? `One-time · about ${formatMoney(Math.round(p.prices.six_months / 6 / 100) * 100, p.currency)}/month`
            : 'One-time · 30 days'
        return (
          <div key={plan.id} className={`card price ${plan.id === 'lifetime' ? 'best' : ''}`} data-testid={`plan-${plan.id}`}>
            {badge && <span className="chip accent tag">{badge}</span>}
            <h3>{plan.name}</h3>
            <div className="amt-row">
              {amount !== null ? <span className="amt" data-testid={`price-${plan.id}`}>{formatMoney(amount, p!.currency)}</span> : <span className="amt skeleton-text">&nbsp;</span>}
              {launch && p && <span className="was" aria-label={`Regular price ${formatMoney(p.prices.lifetime, p.currency)}`}>{formatMoney(p.prices.lifetime, p.currency)}</span>}
            </div>
            <p className="faint" style={{ fontSize: '0.85rem', marginTop: -6 }}>{sub}{launch && p ? ` · ${formatMoney(p.prices.lifetime, p.currency)} after launch` : ''}</p>
            <p className="muted">{plan.blurb}</p>
            <div style={{ flex: 1 }} />
            <button className={`btn lg block ${plan.id === 'lifetime' ? '' : 'ghost'}`} onClick={() => onChoose(plan.id)} disabled={!p || busy !== null || lifetime} data-testid={`buy-${plan.id}`}>
              {busy === plan.id ? 'Opening checkout…' : lifetime ? 'You have lifetime access' : active ? `Extend with ${plan.name}` : `Get ${plan.name}`}
            </button>
          </div>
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

  /** Shows the celebration with what was actually recorded (plan and amount come from our database, not the page). */
  const celebrate = async () => {
    if (!api) return
    await refresh()
    void loadPricing(api, true)
    const last = await api.getLastPayment().catch(() => null)
    setResult({ phase: 'success', extended: ent.active, planLabel: last ? planName(last.plan) : undefined, amount: last ? formatMoney(last.amountPaise, last.currency) : null })
  }

  /**
   * Keeps asking the server (which asks Dodo) until the payment is paid or clearly failed. UPI and some banks take
   * a little while; after ~90s we stop spinning and say so honestly, and the webhook finishes the job in the background.
   */
  const confirmUntilDone = async (check: () => Promise<CheckoutStatus>) => {
    setResult({ phase: 'confirming' })
    const until = Date.now() + 90_000
    while (Date.now() < until) {
      let s: CheckoutStatus = 'pending'
      try { s = await check() } catch { /* network blip: try again */ }
      if (s === 'paid') return celebrate()
      if (s === 'failed') { setResult(null); toast('The payment didn’t go through, so nothing was charged. You can try again.', 'err'); return }
      await new Promise((r) => setTimeout(r, 2500))
    }
    setResult({ phase: 'delayed', retry: () => void confirmUntilDone(check) })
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
    if (c === 'cancel') { toast('Checkout closed. No charge was made.'); return }
    if (status && status !== 'succeeded' && status !== 'processing') { toast('The payment didn’t go through, so nothing was charged. You can try again.', 'err'); return }
    if (!paymentId) { void refresh(); return }
    void confirmUntilDone(byPayment(paymentId))
  }, [api, user, params])

  const choose = async (id: PlanId) => {
    if (!api || !p) return
    if (!user) return openAuth('Sign in first, then pick a plan. Resume scoring is always free.')
    setBusy(id)
    try {
      const session = await api.startCheckout(id, p.geoToken, { amount: priceOf(p, id), currency: p.currency })
      if (!session) { // demo build: no payment step
        return void (await celebrate())
      }
      const out = await openCheckout(session.url, session.testMode, () => api.confirmSession(session.sessionId))
      if (out.kind === 'navigated') return
      if (out.kind === 'paid') return void (await celebrate())
      if (out.kind === 'returned') {
        if (out.status && out.status !== 'succeeded' && out.status !== 'processing') { toast('The payment didn’t go through, so nothing was charged. You can try again.', 'err'); return }
        return void (await confirmUntilDone(out.paymentId ? byPayment(out.paymentId) : () => api.confirmSession(session.sessionId)))
      }
      // closed: Dodo sometimes closes its window right after a successful payment, so ask before saying anything
      const now = await api.confirmSession(session.sessionId).catch(() => 'pending' as CheckoutStatus)
      if (now === 'paid') return void (await celebrate())
      if (now === 'failed') { toast('The payment didn’t go through, so nothing was charged. You can try again.', 'err'); return }
      if (out.attempted || now === 'pending') return void (await confirmUntilDone(() => api.confirmSession(session.sessionId)))
      toast('Checkout closed. No charge was made.')
    } catch (e) {
      const code = e instanceof ApiError ? e.code : null
      if (code === 'price_changed') {
        const np = await loadPricing(api, true)
        toast(p.launch.active && !np.launch.active
          ? `The launch spots just ran out. Lifetime is now ${formatMoney(np.prices.lifetime, np.currency)}. Nothing was charged.`
          : 'Prices were just updated. Please check the new price and try again.', 'err')
      } else if (code === 'already_lifetime') { toast('You already have lifetime access.'); await refresh() }
      else if (code === 'payments_not_configured') toast('Payments aren’t switched on yet. Please check back soon.', 'err')
      else if (code === 'geo_required') toast('We couldn’t confirm your region. Please reload the page and try again.', 'err')
      else toast('Checkout couldn’t start. Please try again in a moment.', 'err')
    } finally {
      setBusy(null)
    }
  }

  const lifetime = ent.active && ent.plan === 'lifetime'
  return (
    <div className="page">
      <div className="page-head" style={{ textAlign: 'center', justifyContent: 'center' }}>
        <div>
          <h1 style={{ fontSize: 'clamp(2rem,5vw,3.4rem)' }}>Pay once. <span className="hl">No subscription.</span></h1>
          <p style={{ margin: '10px auto 0' }}>Resume scoring is free. Pay when you want the Writer, matched jobs and the learning library.{ent.active && !lifetime && ' You already have access; buying again adds time.'}</p>
        </div>
      </div>
      {p?.testMode && <p className="test-banner" role="note">Test mode: use Dodo test cards. No real money moves.</p>}
      {p && !lifetime && <LaunchBar p={p} />}
      {result && (
        <PaymentResult
          phase={result.phase}
          extended={result.extended}
          planLabel={result.planLabel}
          amount={result.amount}
          email={user?.email}
          unlocked={UNLOCKED}
          onPrimary={() => { setResult(null); nav('/writer') }}
          onSecondary={() => { setResult(null); nav('/account') }}
          onRetry={() => result.retry?.()}
          onClose={() => setResult(null)}
        />
      )}
      <PriceCards p={p} onChoose={choose} busy={confirming ? 'month' : busy} active={ent.active} lifetime={lifetime} />
      {p && (
        <ul className="price-facts" data-testid="price-facts">
          <li><Icon name="check" size={15} strokeWidth={3} />{p.currency === 'INR' ? 'Prices in rupees, GST included' : 'Prices in US dollars, taxes included'}</li>
          <li><Icon name="check" size={15} strokeWidth={3} />{p.refundDays}-day money-back guarantee</li>
          <li><Icon name="check" size={15} strokeWidth={3} />One-time payment, never auto-renews</li>
        </ul>
      )}
      <div className="card" style={{ marginTop: 24 }}>
        <b>Every plan includes everything</b>
        <p className="muted" style={{ marginTop: 4 }}>Plans differ only in how long they last.</p>
        <ul className="incl">{PAID_FEATURES.map((f) => <li key={f}><Icon name="check" size={16} strokeWidth={3} />{f}</li>)}</ul>
      </div>
      <div className="card soft" style={{ marginTop: 24 }}>
        <b>Payments and refunds</b>
        <p className="muted" style={{ marginTop: 4 }}>
          Checkout is run by Dodo Payments, our merchant of record, who handles the payment and the tax invoice.
          {p?.currency === 'INR' ? ' Pay with UPI or cards.' : ' Pay with cards and local payment methods.'}
          {' '}Not for you? Email us within {p?.refundDays ?? 7} days of buying for a full refund. Your plan ends when the refund is issued.
          {' '}Prices are set by the region you’re visiting from.
        </p>
      </div>
    </div>
  )
}
