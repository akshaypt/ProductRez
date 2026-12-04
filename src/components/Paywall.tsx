import { useEffect } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { track, trackOnce } from '../lib/analytics'
import { Icon } from './Icon'
import { PAID_FEATURES } from '../data/plans'
import { useApp } from '../state/app'
import { formatMoney, priceOf, usePricing } from '../lib/pricing'

export function LockCard({ title, body, compact = false }: { title: string; body: string; compact?: boolean }) {
  const { api } = useApp()
  const p = usePricing(api)
  const { pathname } = useLocation()
  const feature = pathname.split('/')[1] || 'home'
  useEffect(() => { trackOnce(`paywall:${pathname}`, 'paywall_viewed', { feature }) }, [pathname, feature])
  return (
    <div className="card lock-card" data-testid="paywall">
      <div className="lock-ico">
        <Icon name="lock" size={28} />
      </div>
      <h2 style={{ fontSize: compact ? '1.5rem' : undefined }}>{title}</h2>
      <p className="muted" style={{ maxWidth: '52ch' }}>
        {body}
      </p>
      {!compact && (
        <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'grid', gap: 6, textAlign: 'left', fontSize: '0.95rem' }}>
          {PAID_FEATURES.slice(0, 4).map((f) => (
            <li key={f} style={{ display: 'flex', gap: 8 }}>
              <Icon name="check" size={18} style={{ color: 'var(--green)', flex: 'none', marginTop: 3 }} />
              {f}
            </li>
          ))}
        </ul>
      )}
      <div className="row" style={{ justifyContent: 'center' }}>
        <Link className="btn lg" to="/pricing" onClick={() => track('paywall_cta_clicked', { feature })}>
          {p ? <>Unlock Pro from {formatMoney(p.prices.month, p.currency)}</> : 'See plans'} <Icon name="arrow" size={18} />
        </Link>
      </div>
      <p className="faint" style={{ fontSize: '0.85rem' }}>
        {p
          ? p.launch.active
            ? <>Lifetime at the {formatMoney(priceOf(p, 'lifetime'), p.currency)} launch price · {p.launch.remaining.toLocaleString()} spots left</>
            : <>Lifetime for {formatMoney(priceOf(p, 'lifetime'), p.currency)} · pay once</>
          : 'Pay once. No subscription.'}
      </p>
    </div>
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
