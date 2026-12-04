import { describe, expect, it } from 'vitest'
import { buildPricing, FALLBACK_FEED, formatMoney, priceOf, sixMonthSaving, tierFor } from '../src/lib/pricing'
import { parseReturn } from '../src/lib/checkout'

describe('pricing', () => {
  it('formats rupees and dollars without fake decimals', () => {
    expect(formatMoney(149900, 'INR')).toBe('₹1,499')
    expect(formatMoney(10000000, 'INR')).toBe('₹1,00,000')
    expect(formatMoney(1200, 'USD')).toBe('$12')
    expect(formatMoney(1250, 'USD')).toBe('$12.50')
    expect(formatMoney(8900, 'USD')).toBe('$89')
  })
  it('India sees rupees, everyone else dollars', () => {
    const inr = buildPricing(FALLBACK_FEED, { country: 'IN', currency: 'INR', token: 't' }, false)
    const usd = buildPricing(FALLBACK_FEED, { country: 'DE', currency: 'USD', token: 't' }, false)
    expect(priceOf(inr, 'month')).toBe(29900)
    expect(priceOf(usd, 'six_months')).toBe(3900)
  })
  it('lifetime is at the launch price only while the launch is on', () => {
    const on = buildPricing(FALLBACK_FEED, { country: 'IN', currency: 'INR', token: null }, false)
    const off = buildPricing({ ...FALLBACK_FEED, launch: { ...FALLBACK_FEED.launch, active: false, remaining: 0 } }, { country: 'US', currency: 'USD', token: null }, false)
    expect(priceOf(on, 'lifetime')).toBe(99900)
    expect(priceOf(off, 'lifetime')).toBe(8900)
    expect(tierFor('month', true)).toBe('month')
  })
  it('6-month saving is computed from the real prices', () => {
    expect(sixMonthSaving(buildPricing(FALLBACK_FEED, { country: 'IN', currency: 'INR', token: null }, false))).toBe(67)
    expect(sixMonthSaving(buildPricing(FALLBACK_FEED, { country: 'US', currency: 'USD', token: null }, false))).toBe(46)
  })
  it('reads the payment id from the return URL', () => {
    expect(parseReturn('https://productrez.com/pricing?checkout=return&payment_id=pay_123&status=succeeded')).toEqual({ paymentId: 'pay_123', status: 'succeeded' })
    expect(parseReturn('not a url at all ::')).toEqual({ paymentId: null, status: null })
  })
})
