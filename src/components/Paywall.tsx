import { useEffect, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { ArrowCounterClockwise, CreditCard, LockSimple } from '@phosphor-icons/react'
import { Icon } from './Icon'
import { NavIcon } from './NavIcon'
import { useApp } from '../state/app'
import { formatMoney, priceOf, usePricing, type Pricing } from '../lib/pricing'
import { track, trackOnce } from '../lib/analytics'
import { useCheckout } from '../lib/useCheckout'
import { isWeakBullet } from '../lib/bullets'
import type { Job } from '../lib/types'
import { Loader } from './Loader'

// The paywall is where a free user decides. One card, two halves:
//  left, the locked feature already working on their own data (their matched roles, a real template page);
//  right, the offer: a headline, one line, the price, one button, and the risk taken away under it.
// Nothing is invented: roles, counts and the weak-bullet count are real; the bullet coach is labelled as an example.
// Real urgency only: the launch price and the seats actually left, from the same table checkout uses.

export type PaywallFeature = 'jobs' | 'job' | 'writer' | 'learn'

const COPY: Record<PaywallFeature, { title: string; line: string }> = {
  jobs: { title: 'Your matched roles are waiting.', line: 'Fresh PM roles from company job boards, ranked against your resume.' },
  job: { title: 'This role is part of Pro.', line: 'See how well you match, then apply on the company’s own site.' },
  writer: { title: 'Turn your score into a sharper resume.', line: 'Fix every weak bullet, then download an ATS‑safe PDF.' },
  learn: { title: 'Study what actually moves the needle.', line: 'Guided paths through the best PM videos, books and tools.' },
}

const pctOff = (p: Pricing) => (p.launch.active && p.prices.lifetime > 0 ? Math.round((1 - priceOf(p, 'lifetime') / p.prices.lifetime) * 100) : 0)


/* ---------------------------------------------------------------- what they get, on their own data */

function useJobsPeek(on: boolean) {
  const { api, user } = useApp()
  const [jobs, setJobs] = useState<Job[]>([])
  const [counts, setCounts] = useState<{ US: number; IN: number; total: number } | null>(null)
  useEffect(() => {
    if (!api || !on) return
    let live = true
    api.jobCounts().then((c) => { if (live) setCounts(c) }).catch(() => {})
    if (user) api.peekMatches().then((j) => { if (live) setJobs(j.slice(0, 3)) }).catch(() => {})
    return () => { live = false }
  }, [api, user?.id, on])
  return { jobs, counts }
}

function useWeakBullets(on: boolean) {
  const { api, user } = useApp()
  const [weak, setWeak] = useState<number | null>(null)
  useEffect(() => {
    if (!api || !user || !on) return
    let live = true
    api.getLatestScan().then((s) => { if (live && s) setWeak(s.report.bullets.filter(isWeakBullet).length) }).catch(() => {})
    return () => { live = false }
  }, [api, user?.id, on])
  return weak
}

/** "Bengaluru, Karnataka, India" → "Bengaluru": the first place name is enough on a row. */
const city = (loc?: string | null) => (loc ?? '').split(/[,·|]/)[0].trim()

function JobsShow({ jobs, counts }: { jobs: Job[]; counts: { US: number; IN: number; total: number } | null }) {
  const live = counts && counts.total > 0 ? counts : null
  if (!jobs.length) {
    // no scored resume yet, so nothing is ranked: show what is live and the free step that ranks it
    return (
      <>
        <div className="pw-show-mid">
          {live && (
            <div className="pw-bignum">
              <span className="pw-kick"><i className="pw-dot" aria-hidden="true" />Live now</span>
              <b>{live.total.toLocaleString()}</b>
              <span>PM roles from company job boards</span>
              <small>{live.IN.toLocaleString()} in India · {live.US.toLocaleString()} in the US</small>
            </div>
          )}
          <div className="pw-empty">
            <b>See which roles fit you</b>
            <span>Score your resume and every role gets a match score.</span>
            <Link className="btn ghost sm" to="/score">Score my resume</Link>
          </div>
        </div>
        <p className="pw-also"><NavIcon name="builder" size={16} weight="bold" />Pro also includes the <b>Resume Builder</b></p>
      </>
    )
  }
  return (
    <>
      <div className="pw-show-mid">
        <div className="pw-show-head">
          <b>Top matches for your resume</b>
          {live && <span className="pw-live"><i className="pw-dot" aria-hidden="true" />{live.total.toLocaleString()} live</span>}
        </div>
        <ul className="pw-jobs">
          {jobs.map((j, i) => {
            const hue = [...j.company].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7)
            const score = j.match?.score ?? null
            const where = city(j.location)
            return (
              <li key={j.id} style={{ ['--i' as string]: i }}>
                <span className="pw-logo" style={{ ['--h' as string]: hue }} aria-hidden="true">{j.company.slice(0, 1).toUpperCase()}</span>
                <span className="pw-job"><b>{j.title}</b><small>{j.company}{where && ` · ${where}`}</small></span>
                {score !== null && <span className={'pw-match' + (score >= 70 ? ' hi' : '')} title={`${score}% match`}>{score}%</span>}
                <span className="pw-apply" title="Apply links are part of Pro"><LockSimple size={13} weight="bold" aria-hidden="true" /><span>Apply</span></span>
              </li>
            )
          })}
        </ul>
      </div>
      <p className="pw-also"><NavIcon name="builder" size={16} weight="bold" />Pro also includes the <b>Resume Builder</b></p>
    </>
  )
}

function WriterShow() {
  return (
    <>
      <div className="pw-show-mid">
      <div className="pw-doc"><img src="/templates/northstar.png" alt="Example product manager resume made with the ProductRez Resume Builder" width={612} height={792} loading="lazy" /></div>
      <div className="pw-coach">
        <span className="pw-coach-k"><Icon name="sparkle" size={13} /> Bullet coach <em>example</em></span>
        <p className="pw-before"><span>Worked on the checkout page and improved conversion.</span></p>
        <p className="pw-after">Redesigned checkout for <mark>[number]</mark> monthly buyers, lifting conversion by <mark>[x]%</mark> in one quarter.</p>
        <small>You add the real numbers. It never invents them.</small>
      </div>
      </div>
      <p className="pw-also"><NavIcon name="jobs" size={16} weight="bold" />Pro also includes <b>Early Access Jobs</b></p>
    </>
  )
}

/* ---------------------------------------------------------------- the paywall */

export function LockCard({ feature }: { feature: PaywallFeature }) {
  const { api } = useApp()
  const p = usePricing(api)
  const { choose, intent, busy } = useCheckout(p, { surface: `paywall_${feature}` })
  const writer = feature === 'writer'
  const peek = useJobsPeek(!writer)
  const weak = useWeakBullets(writer)
  useEffect(() => { trackOnce(`paywall:${feature}`, 'paywall_viewed', { feature }) }, [feature])

  const copy = COPY[feature]
  // their own count makes the promise concrete
  const line = writer && weak ? `Fix your ${weak} weak ${weak === 1 ? 'bullet' : 'bullets'}, then download an ATS‑safe PDF.` : copy.line
  const launch = !!p?.launch.active
  const taken = p ? Math.max(0, p.launch.seats - p.launch.remaining) : 0
  // a nearly empty meter undersells the offer: until a tenth of the seats are claimed, say who the price is for instead
  const showMeter = launch && !!p && p.launch.seats > 0 && taken / p.launch.seats >= 0.1
  const off = p ? pctOff(p) : 0
  const life = p ? formatMoney(priceOf(p, 'lifetime'), p.currency) : null
  const buy = (plan: 'lifetime' | 'month') => { track('paywall_cta_clicked', { feature, plan }); void choose(plan) }
  const trust: [ReactNode, string][] = [
    [<LockSimple key="l" size={15} weight="bold" />, 'Secure checkout'],
    [<ArrowCounterClockwise key="r" size={15} weight="bold" />, `${p?.refundDays ?? 7}-day money-back`],
    [<CreditCard key="c" size={15} weight="bold" />, p?.currency === 'INR' ? 'UPI and cards' : 'All major cards'],
  ]

  return (
    <section className="pw" data-testid="paywall" aria-labelledby="pw-title">
      <div className="pw-in">
        <div className={'pw-show ' + (writer ? 'writer' : 'jobs')}>{writer ? <WriterShow /> : <JobsShow {...peek} />}</div>

        <div className="pw-offer">
          {!p ? (
            <p className="pw-pill quiet" style={{ visibility: 'hidden' }} aria-hidden="true">&nbsp;</p>
          ) : launch ? (
            <p className="pw-pill"><i className="pw-dot" aria-hidden="true" /><span>{showMeter ? <>Launch price · <b>{p.launch.remaining.toLocaleString()}</b> of {p.launch.seats.toLocaleString()} spots left</> : <>Launch price for the first <b>{p.launch.seats.toLocaleString()}</b> members</>}</span></p>
          ) : (
            <p className="pw-pill quiet"><Icon name="zap" size={13} /> ProductRez Pro</p>
          )}
          <h2 id="pw-title">{copy.title}</h2>
          <p className="pw-body">{line}</p>

          <div className="pw-price">
            <div className="pw-amt-row">
              {life ? <span className="pw-amt" data-testid="paywall-price">{life}</span> : <span className="pw-amt skel">&nbsp;</span>}
              {launch && p && <s className="pw-was">{formatMoney(p.prices.lifetime, p.currency)}</s>}
              {off > 0 && <span className="pw-off">{off}% off</span>}
            </div>
            <p className="pw-cap">One payment. Lifetime access to everything in Pro.</p>
            {showMeter && p && (
              <div className="pw-meter" role="meter" aria-valuemin={0} aria-valuemax={p.launch.seats} aria-valuenow={taken} aria-label="Launch spots claimed">
                <span style={{ width: `${p.launch.seats ? Math.max(3, Math.min(100, (taken / p.launch.seats) * 100)) : 0}%` }} />
              </div>
            )}
          </div>

          <button
            className="btn lg block pw-cta"
            disabled={!p || busy !== null}
            aria-busy={busy === 'lifetime'}
            onPointerEnter={() => intent('lifetime')} onPointerDown={() => intent('lifetime')} onFocus={() => intent('lifetime')}
            onClick={() => buy('lifetime')}
            data-testid="paywall-buy"
          >
            {busy === 'lifetime' ? <><Loader size="xs" tone="current" />Opening checkout</> : <>Get lifetime access <Icon name="arrow" size={18} /></>}
          </button>
          <ul className="pw-trust">{trust.map(([ic, t]) => <li key={t}>{ic}{t}</li>)}</ul>
          {p && (
            <button type="button" className="pw-alt" disabled={busy !== null} onPointerEnter={() => intent('month')} onFocus={() => intent('month')} onClick={() => buy('month')}>
              {busy === 'month' ? 'Opening…' : <>Not ready? <u>Try 1 month for {formatMoney(priceOf(p, 'month'), p.currency)}</u></>}
            </button>
          )}
        </div>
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
