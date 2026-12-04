// deno-lint-ignore-file no-explicit-any
// @ts-nocheck - Deno runtime
import { adminClient } from './http.ts'
import { capture } from './posthog.ts'

// Dodo Payments (merchant of record): products are created and re-priced from public.plan_prices by this code, checkouts are
// created per purchase, and every webhook re-reads the payment from Dodo so access always matches what Dodo says happened.
// Secrets: DODO_PAYMENTS_API_KEY (test or live key), DODO_PAYMENTS_WEBHOOK_KEY, optional DODO_ENVIRONMENT = test_mode | live_mode,
// GEO_SIGNING_KEY / GEO_SIGNING_KEY_DEV (shared with the Vercel /api/geo function of each site).

export type Mode = 'test' | 'live'
export type Currency = 'INR' | 'USD'
export const PLANS = ['month', 'six_months', 'lifetime'] as const
export const REFUND_DAYS = 7

export function dodoMode(): Mode | null {
  const key = Deno.env.get('DODO_PAYMENTS_API_KEY')
  if (!key) return null
  const env = Deno.env.get('DODO_ENVIRONMENT')
  if (env === 'live_mode') return 'live'
  if (env === 'test_mode' || key.startsWith('dodo_test_')) return 'test'
  return 'live'
}

export const dodoBase = () => { const m = dodoMode(); return m ? `https://${m}.dodopayments.com` : null }

export async function dodo(path: string, init: { method?: string; body?: unknown } = {}) {
  const base = dodoBase()
  if (!base) throw new Error('payments_not_configured')
  const res = await fetch(`${base}${path}`, {
    method: init.method ?? 'GET',
    headers: { Authorization: `Bearer ${Deno.env.get('DODO_PAYMENTS_API_KEY')}`, 'Content-Type': 'application/json' },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  })
  const text = await res.text()
  let data: any = null
  try { data = JSON.parse(text) } catch { /* not json */ }
  return { ok: res.ok, status: res.status, data, text }
}

// ------------------------------------------------------------------ geo: the visitor's country, signed by our Vercel edge
// Token = base64url(JSON {c, exp}) + "." + hex HMAC-SHA256 of that first part. Made by api/geo.mjs from x-vercel-ip-country.
const enc = new TextEncoder()
async function hmacHex(key: string, msg: string) {
  const k = await crypto.subtle.importKey('raw', enc.encode(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  return [...new Uint8Array(await crypto.subtle.sign('HMAC', k, enc.encode(msg)))].map((b) => b.toString(16).padStart(2, '0')).join('')
}
const eq = (a: string, b: string) => a.length === b.length && [...a].reduce((r, c, i) => r | (c.charCodeAt(0) ^ b.charCodeAt(i)), 0) === 0

export async function verifyGeo(token: unknown): Promise<{ country: string; currency: Currency } | null> {
  if (typeof token !== 'string' || token.length > 400) return null
  const [body, sig] = token.split('.')
  if (!body || !sig) return null
  const keys = [Deno.env.get('GEO_SIGNING_KEY'), Deno.env.get('GEO_SIGNING_KEY_DEV')].filter(Boolean) as string[]
  let good = false
  for (const k of keys) if (eq(await hmacHex(k, body), sig)) good = true
  if (!good) return null
  try {
    const p = JSON.parse(atob(body.replace(/-/g, '+').replace(/_/g, '/')))
    if (typeof p.exp !== 'number' || p.exp < Date.now() / 1000) return null
    const country = /^[A-Z]{2}$/.test(p.c) ? p.c : 'US'
    return { country, currency: currencyFor(country) }
  } catch { return null }
}

/** India pays in rupees; everyone else in US dollars. */
export const currencyFor = (country: string): Currency => (country === 'IN' ? 'INR' : 'USD')

// ------------------------------------------------------------------ prices and the launch offer
export async function loadPricing(mode: Mode) {
  const admin = adminClient()
  const [{ data: rows }, { data: launch }] = await Promise.all([
    admin.from('plan_prices').select('plan,currency,amount'),
    admin.rpc('launch_status', { p_mode: mode }),
  ])
  const prices: Record<string, Record<string, number>> = { INR: {}, USD: {} }
  for (const r of rows ?? []) (prices[r.currency] ??= {})[r.plan] = r.amount
  return { prices, launch: launch as { enabled: boolean; seats: number; sold: number; remaining: number; ends_at: string | null; active: boolean } }
}

/** Which price row a plan sells at right now: lifetime is at the launch price while seats last. */
export const tierFor = (plan: string, launchActive: boolean) => (plan === 'lifetime' && launchActive ? 'lifetime_launch' : plan)
export const planForTier = (tier: string) => (tier === 'lifetime_launch' ? 'lifetime' : tier)

const NAMES: Record<string, string> = {
  month: 'ProductRez · 1 month',
  six_months: 'ProductRez · 6 months',
  lifetime: 'ProductRez · Lifetime',
  lifetime_launch: 'ProductRez · Lifetime (launch price)',
}

/** The Dodo product for this tier/currency at this amount: created the first time, re-priced when plan_prices changed. */
export async function ensureProduct(mode: Mode, tier: string, currency: Currency, amount: number): Promise<string> {
  const admin = adminClient()
  const { data: have } = await admin.from('dodo_products').select('product_id,amount').match({ mode, plan: tier, currency }).maybeSingle()
  const price = { type: 'one_time_price', price: amount, currency, discount_bps: 0, purchasing_power_parity: false, tax_inclusive: true }
  if (have) {
    if (have.amount === amount) return have.product_id
    const r = await dodo(`/products/${encodeURIComponent(have.product_id)}`, { method: 'PATCH', body: { price } })
    if (!r.ok) throw new Error(`dodo_reprice_${r.status}: ${r.text?.slice(0, 200)}`)
    await admin.from('dodo_products').update({ amount, updated_at: new Date().toISOString() }).eq('product_id', have.product_id)
    return have.product_id
  }
  const r = await dodo('/products', {
    method: 'POST',
    body: { name: NAMES[tier] ?? `ProductRez · ${tier}`, description: 'Full access to ProductRez. One-time payment, no subscription.', tax_category: 'saas', price, metadata: { tier, app: 'productrez' } },
  })
  const id = r.data?.product_id
  if (!r.ok || !id) throw new Error(`dodo_product_${r.status}: ${r.text?.slice(0, 200)}`)
  const { error } = await admin.from('dodo_products').insert({ mode, plan: tier, currency, product_id: id, amount })
  if (error) {
    // another request created it at the same moment: use theirs (ours is left unused at Dodo, which is harmless)
    const { data: again } = await admin.from('dodo_products').select('product_id').match({ mode, plan: tier, currency }).maybeSingle()
    if (again) return again.product_id
    throw new Error('product_store_failed')
  }
  return id
}

// ------------------------------------------------------------------ webhooks (Standard Webhooks)
const b64ToBytes = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0))

/** HMAC-SHA256 over `${id}.${timestamp}.${body}` with the base64 key behind `whsec_`, compared against each `v1,<sig>`. */
export async function verifyWebhook(raw: string, h: Headers): Promise<boolean> {
  const secret = Deno.env.get('DODO_PAYMENTS_WEBHOOK_KEY')
  const id = h.get('webhook-id') ?? '', ts = h.get('webhook-timestamp') ?? '', sigs = h.get('webhook-signature') ?? ''
  if (!secret || !id || !ts || !sigs) return false
  if (Math.abs(Date.now() / 1000 - Number(ts)) > 300) return false // replay window: 5 minutes
  const keyBytes = b64ToBytes(secret.startsWith('whsec_') ? secret.slice(6) : secret)
  const key = await crypto.subtle.importKey('raw', keyBytes, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(`${id}.${ts}.${raw}`)))
  const expected = btoa(String.fromCharCode(...mac))
  return sigs.split(' ').some((s) => { const [v, sig] = s.split(','); return v === 'v1' && !!sig && eq(sig, expected) })
}

// ------------------------------------------------------------------ settlement
/** What a Dodo payment means for access, from the payment object alone. Pure, so it is unit-tested. */
export function paymentState(p: any): { status: 'created' | 'paid' | 'failed' | 'refunded' | 'disputed' | 'charged_back'; refunded: number } {
  const refunded = (p?.refunds ?? []).filter((r: any) => r?.status === 'succeeded').reduce((s: number, r: any) => s + Number(r?.amount ?? 0), 0)
  const disputes = [...(p?.disputes ?? [])].sort((a: any, b: any) => String(a?.created_at).localeCompare(String(b?.created_at)))
  const lastDispute = disputes.at(-1)?.dispute_status as string | undefined
  if (p?.status !== 'succeeded') {
    return { status: p?.status === 'failed' || p?.status === 'cancelled' ? 'failed' : 'created', refunded }
  }
  if (disputes.some((d: any) => d?.dispute_status === 'dispute_lost' || d?.dispute_status === 'dispute_accepted')) return { status: 'charged_back', refunded }
  const total = Number(p?.total_amount ?? 0)
  if (p?.refund_status === 'full' || (total > 0 && refunded >= total)) return { status: 'refunded', refunded }
  if (lastDispute === 'dispute_opened' || lastDispute === 'dispute_challenged') return { status: 'disputed', refunded }
  return { status: 'paid', refunded }
}

/**
 * Reads the payment from Dodo (never trusts the webhook body or the browser), records it and rebuilds the buyer's access.
 * Safe to call any number of times in any order. `onlyUser`: the return page passes the signed-in user so nobody can claim
 * another person's payment. `retry` tells the webhook whether Dodo should try again later.
 */
export async function settlePayment(paymentId: string, onlyUser?: string): Promise<{ ok: boolean; status?: string; plan?: string; reason?: string; retry?: boolean }> {
  const r = await dodo(`/payments/${encodeURIComponent(paymentId)}`)
  if (!r.ok) return { ok: false, reason: `lookup_${r.status}`, retry: r.status >= 500 || r.status === 429 }
  const p = r.data
  const userId = p?.metadata?.user_id as string | undefined
  if (!userId) return { ok: false, reason: 'not_ours' }
  if (onlyUser && onlyUser !== userId) return { ok: false, reason: 'wrong_user' }

  const admin = adminClient()
  const mode = dodoMode()
  const productId = p?.product_cart?.[0]?.product_id as string | undefined
  const { data: prod } = productId ? await admin.from('dodo_products').select('plan,currency').eq('product_id', productId).maybeSingle() : { data: null }
  // the plan comes from the product that was paid for, not from anything the browser could have sent
  const tier = prod?.plan ?? (p?.metadata?.tier as string | undefined) ?? (p?.metadata?.plan as string | undefined)
  const plan = tier ? planForTier(tier) : null
  if (!plan || !(PLANS as readonly string[]).includes(plan)) return { ok: false, reason: 'no_plan' }

  const orderRef = (p?.checkout_session_id as string | undefined) ?? `pay_${paymentId}`
  const { data: row } = await admin.from('payments').select('id,expected_amount,currency,country,status,paid_at,refunded_amount').or(`order_ref.eq.${orderRef},provider_payment_id.eq.${paymentId}`).limit(1).maybeSingle()
  const st = paymentState(p)
  const total = Math.round(Number(p?.total_amount ?? 0))
  const currency = String(p?.currency ?? row?.currency ?? 'USD')
  const expected = row?.expected_amount ?? (Number(p?.metadata?.expected_amount) || null)
  const country = row?.country ?? (p?.metadata?.country as string | undefined) ?? null
  const flags: string[] = []
  if (st.status !== 'created' && st.status !== 'failed') {
    if (expected != null && total !== expected) flags.push('amount_mismatch')
    if (prod?.currency && prod.currency !== currency) flags.push('currency_mismatch')
    if (currency === 'INR' && p?.card_issuing_country && p.card_issuing_country !== 'IN') flags.push('card_country_mismatch')
  }
  const fields = {
    plan, price_tier: tier, amount_paise: total || expected || 0, currency, provider_payment_id: paymentId, status: st.status,
    refunded_amount: st.refunded, mode, product_id: productId ?? null,
    billing_country: p?.billing?.country ?? null, card_country: p?.card_issuing_country ?? null, flags,
    paid_at: row?.paid_at ?? (st.status === 'created' || st.status === 'failed' ? null : (p?.created_at ?? new Date().toISOString())),
    updated_at: new Date().toISOString(),
  }
  const { error } = row
    ? await admin.from('payments').update(fields).eq('id', row.id)
    : await admin.from('payments').insert({ ...fields, user_id: userId, order_ref: orderRef, expected_amount: expected, country })
  if (error) return { ok: false, reason: `store_failed: ${error.message}`.slice(0, 120), retry: !/foreign key/i.test(error.message) }
  const { error: e2 } = await admin.rpc('recompute_entitlement', { p_user: userId })
  if (e2) return { ok: false, reason: 'recompute_failed', retry: true }
  // product analytics: one event when a payment becomes paid, one when more of it is refunded
  const props = { plan, tier, amount: (total || expected || 0) / 100, currency, mode, country, flags }
  if (st.status === 'paid' && row?.status !== 'paid') {
    await capture('purchase_completed', userId, { ...props, first_record: !row }, { key: paymentId, timestamp: fields.paid_at })
  }
  if (st.refunded > 0 && st.refunded !== (row as { refunded_amount?: number } | null)?.refunded_amount) {
    await capture('purchase_refunded', userId, { ...props, refunded: st.refunded / 100, full: st.status === 'refunded' }, { key: `${paymentId}:${st.refunded}` })
  }
  return { ok: st.status === 'paid', status: st.status, plan }
}
