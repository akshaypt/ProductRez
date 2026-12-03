// deno-lint-ignore-file no-explicit-any
// @ts-nocheck - Deno runtime
import { adminClient, hmacSha256Hex } from './http.ts'

// Dodo Payments: hosted checkout (create session -> redirect), signed webhooks (Standard Webhooks), payment lookup.
// Secrets (Supabase function secrets): DODO_PAYMENTS_API_KEY, DODO_PAYMENTS_WEBHOOK_KEY, DODO_PRODUCT_MONTH, DODO_PRODUCT_SIX_MONTHS, DODO_PRODUCT_LIFETIME.

export const productFor = (plan: string): string | null =>
  Deno.env.get({ month: 'DODO_PRODUCT_MONTH', six_months: 'DODO_PRODUCT_SIX_MONTHS', lifetime: 'DODO_PRODUCT_LIFETIME' }[plan] ?? '') ?? null

export const planForProduct = (productId: string): string | null =>
  ['month', 'six_months', 'lifetime'].find((p) => productFor(p) === productId) ?? null

/** A test key (dodo_test_…) talks to test.dodopayments.com, a live key to live.dodopayments.com. */
export function dodoBase(): string | null {
  const key = Deno.env.get('DODO_PAYMENTS_API_KEY')
  if (!key) return null
  return key.startsWith('dodo_test_') || Deno.env.get('DODO_ENVIRONMENT') === 'test_mode' ? 'https://test.dodopayments.com' : 'https://live.dodopayments.com'
}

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

const b64ToBytes = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0))

/** Standard Webhooks: HMAC-SHA256 over `${id}.${timestamp}.${body}` with the base64 key behind `whsec_`, compared against each `v1,<sig>`. */
export async function verifyWebhook(raw: string, h: Headers): Promise<boolean> {
  const secret = Deno.env.get('DODO_PAYMENTS_WEBHOOK_KEY')
  const id = h.get('webhook-id') ?? '', ts = h.get('webhook-timestamp') ?? '', sigs = h.get('webhook-signature') ?? ''
  if (!secret || !id || !ts || !sigs) return false
  if (Math.abs(Date.now() / 1000 - Number(ts)) > 300) return false // replay window: 5 minutes
  const keyBytes = b64ToBytes(secret.startsWith('whsec_') ? secret.slice(6) : secret)
  const key = await crypto.subtle.importKey('raw', keyBytes, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${id}.${ts}.${raw}`)))
  const expected = btoa(String.fromCharCode(...mac))
  return sigs.split(' ').some((s) => {
    const [v, sig] = s.split(',')
    return v === 'v1' && !!sig && sig.length === expected.length && [...sig].reduce((r, c, i) => r | (c.charCodeAt(0) ^ expected.charCodeAt(i)), 0) === 0
  })
}

/**
 * Looks the payment up at Dodo (never trusts the webhook or the browser alone) and, if it succeeded for a plan we sell, grants it.
 * `onlyUser`: the return page passes the signed-in user so nobody can claim another person's payment.
 */
export async function settlePayment(paymentId: string, onlyUser?: string): Promise<{ ok: boolean; plan?: string; reason?: string }> {
  const r = await dodo(`/payments/${encodeURIComponent(paymentId)}`)
  if (!r.ok) return { ok: false, reason: `lookup_${r.status}` }
  const p = r.data
  if (p?.status !== 'succeeded') return { ok: false, reason: `status_${p?.status ?? 'unknown'}` }
  const userId = p?.metadata?.user_id as string | undefined
  const productId = p?.product_cart?.[0]?.product_id as string | undefined
  // the plan comes from the product that was paid for, not from anything the browser could have sent
  const plan = (productId && planForProduct(productId)) || (p?.metadata?.plan as string | undefined) || null
  if (!userId || !plan || !['month', 'six_months', 'lifetime'].includes(plan)) return { ok: false, reason: 'no_plan' }
  if (onlyUser && onlyUser !== userId) return { ok: false, reason: 'wrong_user' }

  const admin = adminClient()
  const orderRef = (p?.checkout_session_id as string | undefined) ?? `pay_${paymentId}`
  // make sure there is a row to mark paid (the checkout row is keyed by the session id)
  const { data: row } = await admin.from('payments').select('id').eq('order_ref', orderRef).maybeSingle()
  if (!row) {
    const { error } = await admin.from('payments').insert({ user_id: userId, plan, amount_paise: Math.round(Number(p?.total_amount ?? 0)), currency: String(p?.currency ?? 'INR'), order_ref: orderRef })
    if (error) return { ok: false, reason: 'insert_failed' }
  } else {
    await admin.from('payments').update({ amount_paise: Math.round(Number(p?.total_amount ?? 0)), currency: String(p?.currency ?? 'INR') }).eq('order_ref', orderRef)
  }
  const { error } = await admin.rpc('grant_plan', { p_user: userId, p_plan: plan, p_order: orderRef, p_payment: paymentId })
  if (error) return { ok: false, reason: 'grant_failed' }
  return { ok: true, plan }
}
