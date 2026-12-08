import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { planName } from '../data/plans'
import { PaymentResult, type PaymentPhase } from '../components/PaymentResult'
import { useApp } from '../state/app'
import { ApiError, type CheckoutSession, type CheckoutStatus, type PlanId } from './types'
import { formatMoney, loadPricing, priceOf, type Pricing } from './pricing'
import { backCloses, openCheckout, preloadCheckout } from './checkout'
import { track } from './analytics'

// Everything between "the visitor picked a plan" and "they are using Pro": creating the checkout session, opening Dodo's
// overlay, confirming the payment with our server and the success screen. Used by the pricing page and by every paywall,
// so a paywall can take someone straight to checkout instead of sending them to another page first.

export const UNLOCKED = ['The Resume Builder and bullet coach', 'Early Access Jobs, ranked against your resume']
const NOT_CHARGED = 'The payment didn’t go through. You haven’t been charged.'

type Result = { phase: PaymentPhase; extended?: boolean; lifetime?: boolean; until?: string | null; planLabel?: string; amount?: string | null; retry?: () => void }

// The confirmation screen lives above the page, not inside it: a paywall that just sold Pro disappears the moment the
// account unlocks, and the "you're in" moment must not disappear with it. CheckoutResultHost (in the app shell) shows it.
let current: Result | null = null
const listeners = new Set<() => void>()
const setResult = (r: Result | null) => { current = r; listeners.forEach((l) => l()) }
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l) } }
const useResult = () => useSyncExternalStore(subscribe, () => current, () => current)

export function CheckoutResultHost() {
  const { user } = useApp()
  const nav = useNavigate()
  const result = useResult()
  if (!result) return null
  return (
    <PaymentResult
      phase={result.phase}
      extended={result.extended}
      lifetime={result.lifetime}
      until={result.until}
      planLabel={result.planLabel}
      amount={result.amount}
      email={user?.email}
      unlocked={UNLOCKED}
      onPrimary={() => { track('payment_success_cta_clicked', { cta: 'writer' }); setResult(null); nav('/writer') }}
      onSecondary={() => { track('payment_success_cta_clicked', { cta: 'plan' }); setResult(null); nav('/account') }}
      onRetry={() => result.retry?.()}
      onClose={() => setResult(null)}
    />
  )
}

export function useCheckout(p: Pricing | null, opts: { surface: string; handleReturn?: boolean } = { surface: 'pricing' }) {
  const { user, ent, api, openAuth, refresh, toast } = useApp()
  const [busy, setBusy] = useState<PlanId | null>(null)
  const result = useResult()
  const lifetime = ent.active && ent.plan === 'lifetime'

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
    if (!api || !p || !user || busy || !p.paymentsEnabled || lifetime) return
    void sessionFor(id).catch(() => {})
  }
  useEffect(() => { primed.current.clear() }, [p?.currency, p?.prices.lifetime, p?.launch.active, user?.id])

  // get the slow parts out of the way while the visitor reads: wake the checkout function, fetch Dodo's script, open the connection
  const warmed = useRef(false)
  useEffect(() => {
    if (!p || !api || !user || warmed.current || !p.paymentsEnabled || lifetime) return
    warmed.current = true
    api.warmCheckout()
    preloadCheckout(p.testMode)
  }, [p, api, user, lifetime])

  // the checkout in progress, for analytics: which plan and when it started
  const attempt = useRef<{ plan: PlanId; t0: number; shownAt: number } | null>(null)

  /**
   * Shows the celebration with what was actually recorded (plan, amount and end date come from our database, not the page).
   * The "confirming" loader stays up until all of it is loaded, so the page never changes underneath with nothing on top.
   */
  const celebrate = async () => {
    if (!api) return
    if (current?.phase !== 'confirming') setResult({ phase: 'confirming' })
    const wasActive = ent.active
    const [, last, e] = await Promise.all([
      refresh().catch(() => {}),
      api.getLastPayment().catch(() => null),
      api.getEntitlement().catch(() => null),
    ])
    void loadPricing(api, true)
    const a = attempt.current
    track('payment_succeeded', { plan: last?.plan ?? a?.plan ?? 'unknown', amount: last ? last.amountPaise / 100 : null, currency: last?.currency ?? null, seconds_to_confirm: a ? Math.round((Date.now() - a.t0) / 1000) : null, is_extension: wasActive })
    attempt.current = null
    setResult({
      phase: 'success',
      extended: wasActive,
      lifetime: e?.plan === 'lifetime',
      until: e?.active && e.plan !== 'lifetime' ? e.expiresAt : null,
      planLabel: last ? planName(last.plan) : undefined,
      amount: last ? formatMoney(last.amountPaise, last.currency) : null,
    })
  }

  const failed = (reason: string) => {
    if (current?.phase === 'confirming') setResult(null)
    track('payment_failed', { plan: attempt.current?.plan ?? 'unknown', reason })
    attempt.current = null
    toast(NOT_CHARGED, 'err')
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
  const byPayment = (paymentId: string) => async (): Promise<CheckoutStatus> => ((await api!.confirmCheckout(paymentId)) ? 'paid' : 'pending')

  // The hosted-page fallback sends the customer back as /pricing?checkout=return&payment_id=…&status=…
  const [params, setParams] = useSearchParams()
  const returned = useRef(false)
  useEffect(() => {
    if (!opts.handleReturn) return
    const c = params.get('checkout')
    if (returned.current || !c || !api || !user) return
    returned.current = true
    const paymentId = params.get('payment_id')
    const status = params.get('status')
    setParams({}, { replace: true })
    if (c === 'cancel') { track('checkout_closed', { plan: 'unknown', attempted: false, seconds_open: 0 }); return } // they chose to leave checkout: nothing to say
    if (status && status !== 'succeeded' && status !== 'processing') { failed(status); return }
    if (!paymentId) {
      // came back from the hosted page without a payment id: look at the account itself before saying anything
      setResult({ phase: 'confirming' })
      void (async () => {
        const e = await api.getEntitlement().catch(() => null)
        if (e?.active && status === 'succeeded') return void (await celebrate())
        await refresh().catch(() => {})
        setResult(null)
      })()
      return
    }
    void confirmUntilDone(byPayment(paymentId))
  }, [api, user, params])

  const choose = async (id: PlanId) => {
    if (!api || !p) return
    if (!user) return openAuth('Sign in to choose a plan. Resume scoring stays free.')
    setBusy(id)
    // added now, while the tap is fresh, so the phone's back button can close the checkout (or cancel it while it loads)
    const back = backCloses()
    const t0 = Date.now()
    attempt.current = { plan: id, t0, shownAt: t0 }
    track('plan_selected', { plan: id, tier: ent.active ? 'extension' : 'new', amount: priceOf(p, id) / 100, currency: p.currency, is_extension: ent.active, surface: opts.surface })
    try {
      const session = await sessionFor(id)
      primed.current.delete(id) // a session is opened once; the next click gets a fresh one
      if (!session) { // demo build: no payment step
        await back.release()
        return void (await celebrate())
      }
      const out = await openCheckout(session.url, session.testMode, () => api.confirmSession(session.sessionId), (mode) => {
        if (attempt.current) attempt.current.shownAt = Date.now()
        track('checkout_opened', { plan: id, amount: priceOf(p, id) / 100, currency: p.currency, open_ms: Date.now() - t0, mode })
      }, back, (o) => {
        // paid, or paying: cover the page now so the account unlocking underneath isn't the first thing they see
        if (o.kind === 'paid' || o.kind === 'returned' || (o.kind === 'closed' && o.attempted)) setResult({ phase: 'confirming' })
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
      if (!out.attempted && now !== 'pending' && current?.phase === 'confirming') setResult(null)
      if (out.attempted || now === 'pending') return void (await confirmUntilDone(() => api.confirmSession(session.sessionId)))
      // closed before paying: that was their choice, so the page simply stays as it was
      track('checkout_closed', { plan: id, attempted: false, seconds_open: Math.round((Date.now() - (attempt.current?.shownAt ?? t0)) / 1000) })
      attempt.current = null
    } catch (e) {
      const code = e instanceof ApiError ? e.code : null
      track('checkout_failed', { plan: id, reason: code ?? 'error' })
      attempt.current = null
      if (current?.phase === 'confirming') setResult(null) // never leave the loader up over an error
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
      void back.release()
      setBusy(null)
    }
  }


  return { choose, intent, busy: result?.phase === 'confirming' ? (attempt.current?.plan ?? busy ?? 'month') : busy, lifetime }
}
