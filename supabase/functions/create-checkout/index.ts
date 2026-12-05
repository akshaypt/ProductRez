// @ts-nocheck - Deno runtime
import { adminClient, cors, json, requireUser } from '../_shared/http.ts'
import { dodo, dodoMode, ensureProduct, loadPricing, PLANS, tierFor, verifyGeo } from '../_shared/dodo.ts'

// Starts a purchase. The server decides everything that matters: the currency (from the signed visitor country), the price
// (from plan_prices, launch price while seats last) and the product. The browser only says which plan, and what price it
// showed, so the customer is never charged something other than what they saw.
const SITE = 'https://productrez.com'

// Dodo's checkout in ProductRez colours. Inputs get a border that is clearly visible on the background, readable
// placeholders, and our orange for the focus ring and the pay button (dark text on orange, as on the site).
const THEME = {
  radius: '10px',
  font_weight: 'medium',
  dark: {
    bg_primary: '#0e0e0e', bg_secondary: '#1a1a1a',
    border_primary: '#4a4a4a', border_secondary: '#333333',
    text_primary: '#ffffff', text_secondary: '#cfcfcf', text_placeholder: '#9a9a9a', text_error: '#ff7a7a', text_success: '#3ddc97',
    input_focus_border: '#fc8019',
    button_primary: '#fc8019', button_primary_hover: '#ff9a45', button_text_primary: '#1a0f05',
    button_secondary: '#1e1e1e', button_secondary_hover: '#2a2a2a', button_text_secondary: '#ffffff',
  },
  light: {
    bg_primary: '#ffffff', bg_secondary: '#f5f5f5',
    border_primary: '#bdbdbd', border_secondary: '#e0e0e0',
    text_primary: '#0a0a0a', text_secondary: '#484848', text_placeholder: '#6b6b6b', text_error: '#c0262d', text_success: '#0b7a4f',
    input_focus_border: '#e26d0b',
    button_primary: '#fc8019', button_primary_hover: '#e26d0b', button_text_primary: '#1a0f05',
    button_secondary: '#f0f0f0', button_secondary_hover: '#e6e6e6', button_text_secondary: '#0a0a0a',
  },
}
const okOrigin = (o: string) => /^https:\/\/(www\.)?productrez\.com$|^https:\/\/productrez(-app)?(-[a-z0-9-]+)?\.vercel\.app$|^http:\/\/localhost:\d+$/.test(o)

/** Keeps the reason a checkout failed where the team can read it (function logs are not always at hand). Never throws. */
async function logFailure(admin: any, row: { user_id: string; mode: string; plan: string; stage: string; status: number | null; detail: string }) {
  try { await admin.from('checkout_errors').insert({ ...row, detail: row.detail.slice(0, 1000) }) } catch { /* ignore */ }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors(req) })
  // the pricing page pings this when it opens, so the function is already running when someone clicks a plan
  if (new URL(req.url).searchParams.has('warm')) return new Response(null, { status: 204, headers: cors(req) })
  const t0 = Date.now()
  const mark: Record<string, number> = {}
  const lap = (k: string) => { mark[k] = Date.now() - t0 }

  // independent lookups run together: the customer waits for the slowest one, not the sum
  const [{ user }, body] = await Promise.all([requireUser(req), req.json().catch(() => ({}))])
  if (!user) return json(req, { error: 'unauthenticated' }, 401)
  const plan = body?.plan
  if (!PLANS.includes(plan)) return json(req, { error: 'unknown_plan' }, 400)
  const mode = dodoMode()
  if (!mode) return json(req, { error: 'payments_not_configured' }, 503)

  const admin = adminClient()
  const [geo, { data: ent }, { prices, launch }] = await Promise.all([
    verifyGeo(body?.geo),
    admin.from('entitlements').select('lifetime').eq('user_id', user.id).maybeSingle(),
    loadPricing(mode),
  ])
  lap('checks')
  if (!geo) return json(req, { error: 'geo_required' }, 400)
  if (ent?.lifetime) return json(req, { error: 'already_lifetime' }, 409)

  const tier = tierFor(plan, !!launch?.active)
  const amount = prices[geo.currency]?.[tier]
  if (!amount) return json(req, { error: 'price_missing' }, 500)
  // the page showed a different price (launch seats ran out, or a price changed): stop and let it show the new one
  if (body?.expect && (body.expect.amount !== amount || body.expect.currency !== geo.currency)) {
    return json(req, { error: 'price_changed', amount, currency: geo.currency, tier }, 409)
  }

  let productId: string
  try { productId = await ensureProduct(mode, tier, geo.currency, amount) }
  catch (e) {
    await logFailure(admin, { user_id: user.id, mode, plan, stage: 'product', status: null, detail: String(e) })
    return json(req, { error: 'dodo_error', detail: String(e).slice(0, 300) }, 502)
  }
  lap('product')

  const origin = req.headers.get('origin') ?? ''
  const base = okOrigin(origin) ? origin : SITE
  const checkout = {
    product_cart: [{ product_id: productId, quantity: 1 }],
    customer: { email: user.email },
    billing_address: { country: geo.country },
    minimal_address: true, // no street/city form: Dodo only asks for what tax needs (country, plus a ZIP/PIN where required)
    feature_flags: {
      allow_currency_selection: false, // INR for India, USD elsewhere: decided here, not at checkout
      allow_discount_code: false,
      allow_customer_editing_country: false,
      allow_customer_editing_email: false,
      allow_phone_number_collection: false,
    },
    customization: { theme: body?.theme === 'light' ? 'light' : 'dark', theme_config: THEME },
    return_url: `${base}/pricing?checkout=return`,
    cancel_url: `${base}/pricing?checkout=cancel`,
    metadata: { user_id: user.id, plan, tier, currency: geo.currency, country: geo.country, expected_amount: amount, app: 'productrez' },
  }
  let r = await dodo('/checkouts', { method: 'POST', body: checkout })
  // the colours are cosmetic: if Dodo ever rejects them, open the checkout in its default look rather than not at all
  if (r.status === 400 || r.status === 422) {
    console.log(JSON.stringify({ checkout_retry_without_theme: r.text?.slice(0, 300) }))
    const { customization: _drop, ...plain } = checkout
    r = await dodo('/checkouts', { method: 'POST', body: plain })
  }
  lap('dodo')
  if (!r.ok || !r.data?.checkout_url) {
    await logFailure(admin, { user_id: user.id, mode, plan, stage: 'checkout', status: r.status, detail: r.text ?? '' })
    // Dodo has not switched the account on for live payments yet: say checkout is paused, not that something broke
    if (r.status === 403 && /MERCHANT_NOT_LIVE/.test(r.text ?? '')) return json(req, { error: 'payments_not_configured' }, 503)
    return json(req, { error: 'dodo_error', detail: r.text?.slice(0, 300) }, 502)
  }

  await admin.from('payments').insert({
    user_id: user.id, plan, price_tier: tier, amount_paise: amount, expected_amount: amount, currency: geo.currency,
    order_ref: r.data.session_id, mode, product_id: productId, country: geo.country,
  })
  lap('saved')
  console.log(JSON.stringify({ checkout_timing_ms: mark }))
  return json(req, { ms: mark, url: r.data.checkout_url, session_id: r.data.session_id, plan, tier, amount, currency: geo.currency, test_mode: mode === 'test' })
})
