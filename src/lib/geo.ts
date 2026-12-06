import { useEffect, useState } from 'react'
import type { Currency } from './util'

// The visitor's country decides the currency everywhere: rupees for India, US dollars for everyone else.
// /api/geo reads it from Vercel's edge (and signs it for checkout); without it (local dev, demo builds) the time zone is the guess.

export interface Geo { country: string; currency: Currency; token: string | null }

const currencyOf = (country: string): Currency => (country === 'IN' ? 'INR' : 'USD')

/** Best guess from the time zone, available at once. Only used for display, never to charge. */
export function guessCountry(): string {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone
    return tz === 'Asia/Kolkata' || tz === 'Asia/Calcutta' ? 'IN' : 'US'
  } catch { return 'US' }
}

let known: Geo | null = null
let pending: Promise<Geo> | null = null

/** The visitor's country from /api/geo. `fresh` fetches a new signed token (checkout needs one that has not expired). */
export function getGeo(fresh = false): Promise<Geo> {
  if (pending && !fresh) return pending
  pending = (async () => {
    try {
      const r = await fetch('/api/geo', { cache: 'no-store' })
      const ct = r.headers.get('content-type') ?? ''
      if (r.ok && ct.includes('json')) {
        const g = await r.json()
        if (g && /^[A-Z]{2}$/.test(g.country)) return (known = { country: g.country, currency: currencyOf(g.country), token: typeof g.token === 'string' ? g.token : null })
      }
    } catch { /* fall through */ }
    const country = guessCountry()
    return (known = { country, currency: currencyOf(country), token: null })
  })()
  return pending
}

/** The currency to show this visitor: the time-zone guess at first, then what /api/geo says. */
export function useVisitorCurrency(): Currency {
  const [c, setC] = useState<Currency>(() => known?.currency ?? currencyOf(guessCountry()))
  useEffect(() => {
    let on = true
    void getGeo().then((g) => { if (on) setC(g.currency) })
    return () => { on = false }
  }, [])
  return c
}
