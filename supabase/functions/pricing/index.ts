// @ts-nocheck - Deno runtime
import { cors, json } from '../_shared/http.ts'
import { dodoMode, loadPricing, REFUND_DAYS } from '../_shared/dodo.ts'

// Public: what each plan costs in each currency, and how many launch seats are left. The page shows the visitor's currency,
// which comes from /api/geo; the checkout re-checks everything server-side, so nothing here is trusted later.
Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors(req) })
  const mode = dodoMode() ?? 'live'
  const { prices, launch } = await loadPricing(mode)
  return json(req, {
    prices,
    launch: { active: !!launch?.active, seats: launch?.seats ?? 0, remaining: launch?.remaining ?? 0, ends_at: launch?.ends_at ?? null },
    refund_days: REFUND_DAYS,
    payments_enabled: !!dodoMode(),
    test_mode: mode === 'test',
  })
})
