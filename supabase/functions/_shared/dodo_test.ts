// @ts-nocheck - Deno runtime
// Run: deno test --allow-env --allow-net supabase/functions/_shared/dodo_test.ts
import { currencyFor, paymentState, planForTier, tierFor, verifyGeo, verifyWebhook } from './dodo.ts'

const ok = (c: boolean, m: string) => { if (!c) throw new Error(m) }
const eq = (a: unknown, b: unknown, m = '') => ok(JSON.stringify(a) === JSON.stringify(b), `${m}: ${JSON.stringify(a)} != ${JSON.stringify(b)}`)

Deno.test('paymentState', () => {
  const base = { status: 'succeeded', total_amount: 99900, refunds: [], disputes: [] }
  eq(paymentState(base).status, 'paid', 'succeeded')
  eq(paymentState({ ...base, status: 'processing' }).status, 'created', 'processing')
  eq(paymentState({ ...base, status: 'failed' }).status, 'failed', 'failed')
  eq(paymentState({ ...base, status: 'cancelled' }).status, 'failed', 'cancelled')
  eq(paymentState({ ...base, refund_status: 'full', refunds: [{ status: 'succeeded', amount: 99900 }] }), { status: 'refunded', refunded: 99900 }, 'full refund')
  eq(paymentState({ ...base, refunds: [{ status: 'pending', amount: 99900 }] }).status, 'paid', 'pending refund keeps access')
  eq(paymentState({ ...base, refund_status: 'partial', refunds: [{ status: 'succeeded', amount: 10000 }] }), { status: 'paid', refunded: 10000 }, 'partial')
  eq(paymentState({ ...base, refunds: [{ status: 'succeeded', amount: 50000 }, { status: 'succeeded', amount: 49900 }] }).status, 'refunded', 'two partials = full')
  eq(paymentState({ ...base, disputes: [{ dispute_status: 'dispute_opened', created_at: '2026-01-01' }] }).status, 'disputed', 'opened')
  eq(paymentState({ ...base, disputes: [{ dispute_status: 'dispute_won', created_at: '2026-01-02' }, { dispute_status: 'dispute_opened', created_at: '2026-01-01' }] }).status, 'paid', 'won after opened')
  eq(paymentState({ ...base, disputes: [{ dispute_status: 'dispute_lost', created_at: '2026-01-01' }] }).status, 'charged_back', 'lost')
  eq(paymentState({ ...base, disputes: [{ dispute_status: 'dispute_accepted', created_at: '2026-01-01' }] }).status, 'charged_back', 'accepted')
})

Deno.test('tiers and currency', () => {
  eq(tierFor('lifetime', true), 'lifetime_launch'); eq(tierFor('lifetime', false), 'lifetime'); eq(tierFor('month', true), 'month')
  eq(planForTier('lifetime_launch'), 'lifetime'); eq(planForTier('six_months'), 'six_months')
  eq(currencyFor('IN'), 'INR'); eq(currencyFor('US'), 'USD'); eq(currencyFor('GB'), 'USD')
})

async function sign(key: string, body: string) {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  return [...new Uint8Array(await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(body)))].map((b) => b.toString(16).padStart(2, '0')).join('')
}
const b64u = (s: string) => btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')

Deno.test('verifyGeo', async () => {
  Deno.env.set('GEO_SIGNING_KEY', 'prod-key'); Deno.env.set('GEO_SIGNING_KEY_DEV', 'dev-key')
  const mk = async (c: string, exp: number, key = 'prod-key') => { const b = b64u(JSON.stringify({ c, exp })); return `${b}.${await sign(key, b)}` }
  const later = Date.now() / 1000 + 600
  eq(await verifyGeo(await mk('IN', later)), { country: 'IN', currency: 'INR' }, 'india')
  eq(await verifyGeo(await mk('DE', later, 'dev-key')), { country: 'DE', currency: 'USD' }, 'dev key')
  eq(await verifyGeo(await mk('IN', later, 'wrong')), null, 'bad key')
  eq(await verifyGeo(await mk('IN', Date.now() / 1000 - 1)), null, 'expired')
  const t = await mk('US', later); const forged = b64u(JSON.stringify({ c: 'IN', exp: later })) + '.' + t.split('.')[1]
  eq(await verifyGeo(forged), null, 'swapped country')
  eq(await verifyGeo(undefined), null, 'missing'); eq(await verifyGeo('x'), null, 'junk')
})

Deno.test('verifyWebhook', async () => {
  const secret = btoa('webhook-secret-bytes')
  Deno.env.set('DODO_PAYMENTS_WEBHOOK_KEY', `whsec_${secret}`)
  const id = 'msg_1', ts = String(Math.floor(Date.now() / 1000)), body = '{"type":"payment.succeeded"}'
  const k = await crypto.subtle.importKey('raw', Uint8Array.from(atob(secret), (c) => c.charCodeAt(0)), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const sig = btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(`${id}.${ts}.${body}`)))))
  const h = (s: string, t = ts) => new Headers({ 'webhook-id': id, 'webhook-timestamp': t, 'webhook-signature': s })
  ok(await verifyWebhook(body, h(`v1,${sig}`)), 'valid')
  ok(await verifyWebhook(body, h(`v1,bogus v1,${sig}`)), 'second of two')
  ok(!(await verifyWebhook(body + ' ', h(`v1,${sig}`))), 'tampered body')
  ok(!(await verifyWebhook(body, h(`v1,${sig}`, String(Number(ts) - 600)))), 'stale')
})
