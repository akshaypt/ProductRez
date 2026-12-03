// @ts-nocheck - Deno runtime
import { settlePayment, verifyWebhook } from '../_shared/dodo.ts'

// Dodo dashboard -> Developer -> Webhooks -> add endpoint <project>/functions/v1/dodo-webhook, event "payment.succeeded".
Deno.serve(async (req) => {
  const raw = await req.text()
  if (!(await verifyWebhook(raw, req.headers))) return new Response('bad signature', { status: 401 })

  let evt: any
  try { evt = JSON.parse(raw) } catch { return new Response('bad json', { status: 400 }) }
  if (evt.type !== 'payment.succeeded') return new Response('ignored')
  const paymentId = evt.data?.payment_id
  if (!paymentId) return new Response('no payment id', { status: 400 })

  const r = await settlePayment(paymentId)
  // a non-2xx makes Dodo retry; only retry when it could still succeed (our side failed), not when the payment is not one of ours
  if (!r.ok && /^(lookup_5|grant_failed|insert_failed)/.test(r.reason ?? '')) return new Response(r.reason, { status: 500 })
  return new Response(r.ok ? 'ok' : `skipped: ${r.reason}`)
})
