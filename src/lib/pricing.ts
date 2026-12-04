import { useEffect, useState } from 'react'
import type { Api, PlanId } from './types'

// Prices come from the server (public.plan_prices) and the currency from where the visitor is: India pays in rupees,
// everyone else in US dollars. The page cannot change either; the checkout re-checks both on the server.

export type Currency = 'INR' | 'USD'
export type Tier = PlanId | 'lifetime_launch'

export interface Pricing {
  currency: Currency
  country: string
  /** Signed visitor country from /api/geo. The checkout needs it; null when it could not be fetched. */
  geoToken: string | null
  /** Smallest unit (paise / cents), tax included. */
  prices: Record<Tier, number>
  launch: { active: boolean; seats: number; remaining: number; endsAt: string | null }
  refundDays: number
  paymentsEnabled: boolean
  testMode: boolean
  /** True while showing the built-in fallback because the server could not be reached. */
  fallback: boolean
}

export interface PricingFeed {
  prices: Record<Currency, Record<Tier, number>>
  launch: { active: boolean; seats: number; remaining: number; ends_at: string | null }
  refund_days: number
  payments_enabled: boolean
  test_mode: boolean
}

/** Only used if the price list cannot be loaded (offline, demo build). Mirrors the seed in the pricing migration. */
export const FALLBACK_FEED: PricingFeed = {
  prices: {
    INR: { month: 29900, six_months: 59900, lifetime: 149900, lifetime_launch: 99900 },
    USD: { month: 1200, six_months: 3900, lifetime: 8900, lifetime_launch: 4900 },
  },
  launch: { active: true, seats: 100, remaining: 100, ends_at: null },
  refund_days: 7,
  payments_enabled: false,
  test_mode: false,
}

export const PLAN_DAYS: Record<PlanId, number | null> = { month: 30, six_months: 182, lifetime: null }

/** ₹1,499 / $12 / $12.50: whole amounts without decimals, Indian digit grouping for rupees. */
export function formatMoney(minor: number, currency: string): string {
  const major = minor / 100
  const whole = Number.isInteger(major)
  if (currency === 'INR') return `₹${major.toLocaleString('en-IN', { minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: 2 })}`
  if (currency === 'USD') return `$${major.toLocaleString('en-US', { minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: 2 })}`
  return `${currency} ${major.toLocaleString('en-US', { minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: 2 })}`
}

/** The tier a plan sells at right now (lifetime is at the launch price while seats last). */
export const tierFor = (plan: PlanId, launchActive: boolean): Tier => (plan === 'lifetime' && launchActive ? 'lifetime_launch' : plan)

/** Amount the checkout will charge for a plan. */
export const priceOf = (p: Pricing, plan: PlanId): number => p.prices[tierFor(plan, p.launch.active)]

/** 6 months vs paying monthly for 6 months, in whole percent. */
export const sixMonthSaving = (p: Pricing) => Math.round((1 - p.prices.six_months / (p.prices.month * 6)) * 100)

/** Best guess of the country when /api/geo is not there (local dev, demo builds): only used for display, never to charge. */
function guessCountry(): string {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone
    return tz === 'Asia/Kolkata' || tz === 'Asia/Calcutta' ? 'IN' : 'US'
  } catch { return 'US' }
}

async function fetchGeo(): Promise<{ country: string; currency: Currency; token: string | null }> {
  try {
    const r = await fetch('/api/geo', { cache: 'no-store' })
    const ct = r.headers.get('content-type') ?? ''
    if (r.ok && ct.includes('json')) {
      const g = await r.json()
      if (g && /^[A-Z]{2}$/.test(g.country)) return { country: g.country, currency: g.country === 'IN' ? 'INR' : 'USD', token: typeof g.token === 'string' ? g.token : null }
    }
  } catch { /* fall through */ }
  const country = guessCountry()
  return { country, currency: country === 'IN' ? 'INR' : 'USD', token: null }
}

export function buildPricing(feed: PricingFeed, geo: { country: string; currency: Currency; token: string | null }, fallback: boolean): Pricing {
  return {
    currency: geo.currency,
    country: geo.country,
    geoToken: geo.token,
    prices: feed.prices[geo.currency],
    launch: { active: !!feed.launch.active, seats: feed.launch.seats, remaining: feed.launch.remaining, endsAt: feed.launch.ends_at },
    refundDays: feed.refund_days,
    paymentsEnabled: feed.payments_enabled,
    testMode: feed.test_mode,
    fallback,
  }
}

let cached: { at: number; promise: Promise<Pricing> } | null = null
const listeners = new Set<(p: Pricing) => void>()

/** Loads (or reuses, for a minute) the visitor's pricing. `fresh` forces a reload, e.g. after "price changed". */
export function loadPricing(api: Api | null, fresh = false): Promise<Pricing> {
  if (!fresh && cached && Date.now() - cached.at < 60_000) return cached.promise
  const promise = (async () => {
    const [geo, feed] = await Promise.all([
      fetchGeo(),
      api ? api.getPricing().catch(() => null) : Promise.resolve(null),
    ])
    const p = buildPricing(feed ?? FALLBACK_FEED, geo, !feed)
    listeners.forEach((l) => l(p))
    return p
  })()
  cached = { at: Date.now(), promise }
  promise.catch(() => { cached = null })
  return promise
}

export function usePricing(api: Api | null): Pricing | null {
  const [p, setP] = useState<Pricing | null>(null)
  useEffect(() => {
    let live = true
    const on = (x: Pricing) => { if (live) setP(x) }
    listeners.add(on)
    loadPricing(api).then(on).catch(() => {})
    return () => { live = false; listeners.delete(on) }
  }, [api])
  return p
}
