// @ts-nocheck - Deno runtime
import { adminClient, cors, json, requireUser } from '../_shared/http.ts'
import { dodo, settlePayment } from '../_shared/dodo.ts'

// Called by the app during and right after checkout. It asks Dodo directly what happened and updates access, so the
// customer never waits on the webhook (which can lag by half a minute). The webhook does the same and is the safety net.
//   { payment_id }  - from the return URL
//   { session_id }  - the checkout this user started; we look up its payment at Dodo
// Answers { status: 'paid' | 'pending' | 'failed' | 'none' } ('none' = no payment attempted yet).
const PENDING = new Set(['processing', 'requires_customer_action', 'requires_merchant_action', 'requires_payment_method', 'requires_confirmation', 'requires_capture'])

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors(req) })
  const { user } = await requireUser(req)
  if (!user) return json(req, { error: 'unauthenticated' }, 401)
  const body = await req.json().catch(() => ({}))
  let paymentId: string | null = typeof body?.payment_id === 'string' && body.payment_id.length <= 100 ? body.payment_id : null
  const sessionId: string | null = typeof body?.session_id === 'string' && body.session_id.length <= 100 ? body.session_id : null
  if (!paymentId && !sessionId) return json(req, { error: 'bad_request' }, 400)

  if (!paymentId && sessionId) {
    // only the person who started this checkout may ask about it
    const { data: row } = await adminClient().from('payments').select('user_id,status').eq('order_ref', sessionId).maybeSingle()
    if (!row || row.user_id !== user.id) return json(req, { error: 'not_found' }, 404)
    if (row.status === 'paid') return json(req, { ok: true, status: 'paid' })
    const r = await dodo(`/checkouts/${encodeURIComponent(sessionId)}`)
    if (!r.ok) return json(req, { ok: false, status: 'pending', reason: `lookup_${r.status}` })
    paymentId = r.data?.payment_id ?? null
    if (!paymentId) return json(req, { ok: false, status: 'none' })
    const ps = r.data?.payment_status as string | null
    if (ps && ps !== 'succeeded') return json(req, { ok: false, status: ps === 'failed' || ps === 'cancelled' ? 'failed' : PENDING.has(ps) ? 'pending' : 'pending' })
  }

  const s = await settlePayment(paymentId!, user.id)
  if (s.reason === 'wrong_user') return json(req, { ok: false, reason: 'wrong_user' }, 403)
  const status = s.ok ? 'paid' : s.status === 'failed' ? 'failed' : s.status === 'created' || s.retry ? 'pending' : (s.status ?? 'pending')
  return json(req, { ok: s.ok, status, plan: s.plan })
})
