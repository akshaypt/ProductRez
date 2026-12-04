// @ts-nocheck - Deno runtime
import { cors, json, requireUser } from '../_shared/http.ts'
import { settlePayment } from '../_shared/dodo.ts'

// Called by the app right after checkout. It asks Dodo directly what happened to the payment and updates access, so the
// customer does not wait on the webhook. The webhook (dodo-webhook) does the same and is the safety net.
Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors(req) })
  const { user } = await requireUser(req)
  if (!user) return json(req, { error: 'unauthenticated' }, 401)
  const { payment_id } = await req.json().catch(() => ({}))
  if (!payment_id || typeof payment_id !== 'string' || payment_id.length > 100) return json(req, { error: 'bad_request' }, 400)
  const r = await settlePayment(payment_id, user.id)
  return r.ok ? json(req, { ok: true, plan: r.plan }) : json(req, { ok: false, status: r.status, reason: r.reason }, r.reason === 'wrong_user' ? 403 : 200)
})
