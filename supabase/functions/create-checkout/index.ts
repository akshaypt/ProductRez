// @ts-nocheck - Deno runtime
import { adminClient, cors, json, PLANS, requireUser } from '../_shared/http.ts'
import { dodo, dodoBase, productFor } from '../_shared/dodo.ts'

// Creates a Dodo hosted-checkout session for a plan and returns its URL. The browser then goes to that page to pay.
const SITE = 'https://productrez.com'
const okOrigin = (o: string) => /^https:\/\/(www\.)?productrez\.com$|^https:\/\/productrez(-app)?\.vercel\.app$|^http:\/\/localhost:\d+$/.test(o)

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors(req) })
  const { user } = await requireUser(req)
  if (!user) return json(req, { error: 'unauthenticated' }, 401)

  const { plan } = await req.json().catch(() => ({}))
  const p = PLANS[plan]
  if (!p) return json(req, { error: 'unknown_plan' }, 400)

  const productId = productFor(plan)
  if (!dodoBase() || !productId) return json(req, { error: 'payments_not_configured' }, 503)

  const origin = req.headers.get('origin') ?? ''
  const base = okOrigin(origin) ? origin : SITE
  const r = await dodo('/checkouts', {
    method: 'POST',
    body: {
      product_cart: [{ product_id: productId, quantity: 1 }],
      customer: { email: user.email },
      return_url: `${base}/pricing?checkout=return`,
      metadata: { user_id: user.id, plan },
    },
  })
  if (!r.ok || !r.data?.checkout_url) return json(req, { error: 'dodo_error', detail: r.text?.slice(0, 300) }, 502)

  await adminClient().from('payments').insert({
    user_id: user.id,
    plan,
    amount_paise: p.amountPaise,
    order_ref: r.data.session_id,
  })
  return json(req, { url: r.data.checkout_url, plan, label: p.label })
})
