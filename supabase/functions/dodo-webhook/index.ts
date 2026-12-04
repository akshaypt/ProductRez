// @ts-nocheck - Deno runtime
import { settlePayment, verifyWebhook } from '../_shared/dodo.ts'

// Dodo dashboard -> Developer -> Webhooks -> endpoint <project>/functions/v1/dodo-webhook with the payment.*, refund.* and
// dispute.* events. Whatever the event, the payment is re-read from Dodo and access rebuilt, so order and repeats don't matter.
Deno.serve(async (req) => {
  const raw = await req.text()
  if (!(await verifyWebhook(raw, req.headers))) return new Response('bad signature', { status: 401 })

  let evt: any
  try { evt = JSON.parse(raw) } catch { return new Response('bad json', { status: 400 }) }
  const type = String(evt?.type ?? '')
  if (!/^(payment|refund|dispute)\./.test(type)) return new Response('ignored')
  const paymentId = evt?.data?.payment_id
  if (!paymentId) return new Response('no payment id')

  const r = await settlePayment(String(paymentId))
  console.log(JSON.stringify({ type, paymentId, ...r }))
  // a non-2xx makes Dodo retry (up to 8 times); only ask for that when a retry could help
  if (!r.ok && r.retry) return new Response(r.reason ?? 'retry', { status: 500 })
  return new Response(r.ok ? 'ok' : `recorded: ${r.status ?? r.reason}`)
})
