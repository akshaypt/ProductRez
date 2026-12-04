import { useEffect, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { PAID_FEATURES, PLANS, rupees } from '../data/plans'
import { Icon } from '../components/Icon'
import { useApp } from '../state/app'
import { ApiError, type PlanId } from '../lib/types'

export function PriceCards({ onChoose, busy, active = false, lifetime = false }: { onChoose: (id: PlanId) => void; busy: PlanId | null; active?: boolean; lifetime?: boolean }) {
  return (
    <div className="price-grid">
      {PLANS.map((p) => (
        <div key={p.id} className={`card price ${p.id === 'lifetime' ? 'best' : ''}`}>
          {p.badge && <span className="chip accent tag">{p.badge}</span>}
          <h3>{p.name}</h3>
          <div><span className="amt">{rupees(p.price)}</span></div>
          <p className="faint" style={{ fontSize: '0.85rem', marginTop: -6 }}>{p.per}{p.perMonth ? ` · ${p.perMonth}` : ''}</p>
          <p className="muted">{p.blurb}</p>
          <div style={{ flex: 1 }} />
          <button className={`btn lg block ${p.id === 'lifetime' ? '' : 'ghost'}`} onClick={() => onChoose(p.id)} disabled={busy !== null || lifetime} data-testid={`buy-${p.id}`}>
            {busy === p.id ? 'Opening checkout…' : lifetime ? 'You have lifetime access' : active ? `Extend with ${p.name}` : `Get ${p.name}`}
          </button>
        </div>
      ))}
    </div>
  )
}

export default function Pricing() {
  const { user, ent, api, openAuth, refresh, toast } = useApp()
  const nav = useNavigate()
  const [busy, setBusy] = useState<PlanId | null>(null)

  // Dodo sends the customer back here as /pricing?checkout=return&payment_id=…&status=succeeded. Ask the server to confirm and unlock.
  const [params, setParams] = useSearchParams()
  const returned = useRef(false)
  useEffect(() => {
    if (returned.current || params.get('checkout') !== 'return' || !api || !user) return
    returned.current = true
    const paymentId = params.get('payment_id')
    const status = params.get('status')
    setParams({}, { replace: true })
    if (status && status !== 'succeeded') { toast('Payment was not completed. No charge was made.', 'err'); return }
    if (!paymentId) { void refresh(); return }
    setBusy('month') // keeps the cards from being clicked again while we confirm
    ;(async () => {
      let ok = false
      for (let i = 0; i < 6 && !ok; i++) {
        try { ok = await api.confirmCheckout(paymentId) } catch { /* retry */ }
        if (!ok) await new Promise((r) => setTimeout(r, 2000))
      }
      await refresh()
      setBusy(null)
      if (ok) { toast('Payment confirmed. Everything is unlocked.'); setTimeout(() => nav('/writer'), 1600) }
      else toast('We are still confirming your payment. If your plan does not appear in a few minutes, write to us and we will sort it out.', 'err')
    })()
  }, [api, user, params])

  const choose = async (id: PlanId) => {
    if (!api) return
    if (!user) return openAuth('Sign in first, then pick a plan. Resume scoring is always free.')
    setBusy(id)
    try {
      await api.startCheckout(id)
      await refresh()
      toast(ent.active ? 'Payment confirmed. Your plan is extended.' : 'Payment confirmed. Everything is unlocked.')
      setTimeout(() => nav(ent.active ? '/account' : '/writer'), 1600)
    } catch (e) {
      if (e instanceof ApiError && e.code === 'cancelled') toast('Checkout closed. No charge was made.')
      else if (e instanceof ApiError && e.code === 'payments_not_configured') toast('Payments aren’t switched on yet. Please check back soon.', 'err')
      else toast(e instanceof Error ? e.message : 'Payment failed', 'err')
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="page">
      <div className="page-head" style={{ textAlign: 'center', justifyContent: 'center' }}>
        <div>
          <h1 style={{ fontSize: 'clamp(2rem,5vw,3.4rem)' }}>One price. <span className="hl">Zero subscriptions.</span></h1>
          <p style={{ margin: '10px auto 0' }}>Resume scoring is free. Pay only when you want the Writer, daily jobs and the learning library.{ent.active && ent.plan !== 'lifetime' && ' You already have access, but you can extend your plan.'}</p>
        </div>
      </div>
      <PriceCards onChoose={choose} busy={busy} active={ent.active} lifetime={ent.active && ent.plan === 'lifetime'} />
      <div className="card" style={{ marginTop: 24 }}>
        <b>Every plan includes everything</b>
        <p className="muted" style={{ marginTop: 4 }}>Plans differ only in how long they last.</p>
        <ul className="incl">{PAID_FEATURES.map((f) => <li key={f}><Icon name="check" size={16} strokeWidth={3} />{f}</li>)}</ul>
      </div>
      <div className="card soft" style={{ marginTop: 24 }}>
        <b>Payments</b>
        <p className="muted" style={{ marginTop: 4 }}>Secure checkout by Dodo Payments, our payment partner: cards, UPI and local payment methods. Plans are one-time purchases and never auto-renew; buying again while active adds time.</p>
      </div>
    </div>
  )
}
