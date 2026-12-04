// @ts-nocheck - Deno runtime
// Server-side product events (payments), sent to PostHog's public capture API.
// The browser identifies each signed-in person by their account id, so using the same id here puts the purchase on the
// same person as their clicks. The event id is derived from the payment, so the webhook and the return page can both
// report the same payment and PostHog keeps one. Analytics never fails a payment: every error is swallowed.

// A project token is public (it ships in the web app); the env var lets another project be used without a code change.
const TOKEN = Deno.env.get('POSTHOG_PROJECT_TOKEN') ?? 'phc_xXwEazZYFXpqvG2gjwNNFwbojwNcHzCWqUP7C8SDcKzJ'
const HOST = Deno.env.get('POSTHOG_HOST') ?? 'https://us.i.posthog.com'

/** A stable UUID (v5-style layout) from any key, so repeats of the same fact share one event id. */
async function uuidFor(key: string): Promise<string> {
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`productrez:${key}`))).slice(0, 16)
  h[6] = (h[6] & 0x0f) | 0x50
  h[8] = (h[8] & 0x3f) | 0x80
  const x = [...h].map((b) => b.toString(16).padStart(2, '0')).join('')
  return `${x.slice(0, 8)}-${x.slice(8, 12)}-${x.slice(12, 16)}-${x.slice(16, 20)}-${x.slice(20)}`
}

export async function capture(event: string, distinctId: string, properties: Record<string, unknown>, opts: { key: string; timestamp?: string | null }): Promise<void> {
  if (!TOKEN) return
  try {
    const body = {
      api_key: TOKEN,
      event,
      distinct_id: distinctId,
      uuid: await uuidFor(`${event}:${opts.key}`),
      timestamp: opts.timestamp ?? new Date().toISOString(),
      properties: { ...properties, $lib: 'productrez-server', source: 'server' },
    }
    await fetch(`${HOST}/i/v0/e/`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(3000) })
  } catch { /* never let analytics break a payment */ }
}
