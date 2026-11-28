// @ts-nocheck - Deno runtime
import { cors, hasAccess, json, requireUser } from '../_shared/http.ts'

// Compiles LaTeX to a real PDF through the separate compiler service (services/latex-compiler).
// This function is the gate: signed in, Pro, small input, and a light per-person throttle.
const URL_ = Deno.env.get('LATEX_COMPILER_URL') ?? ''
const KEY = Deno.env.get('LATEX_COMPILER_KEY') ?? ''
const MAX_SOURCE = 120_000

// Best-effort per isolate: at most 20 compiles a minute per person. The compiler also caps parallel jobs.
const recent = new Map<string, number[]>()
const throttled = (uid: string) => {
  const now = Date.now()
  const hits = (recent.get(uid) ?? []).filter((t) => now - t < 60_000)
  if (hits.length >= 20) { recent.set(uid, hits); return true }
  hits.push(now); recent.set(uid, hits); return false
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors(req) })
  const { sb, user } = await requireUser(req)
  if (!user) return json(req, { error: 'unauthenticated' }, 401)
  if (!(await hasAccess(sb, user.id))) return json(req, { error: 'paywall' }, 402)
  if (!URL_ || !KEY) return json(req, { error: 'not_configured' }, 501)

  const body = await req.json().catch(() => null)
  const source = body?.source
  if (typeof source !== 'string' || !source.trim()) return json(req, { error: 'bad_request' }, 400)
  if (source.length > MAX_SOURCE) return json(req, { ok: false, errors: [{ line: null, message: 'The document is too large for a resume.' }] }, 413)
  if (throttled(user.id)) return json(req, { ok: false, busy: true, errors: [{ line: null, message: 'Compiling too fast. Wait a few seconds.' }] }, 429)

  try {
    const r = await fetch(`${URL_.replace(/\/$/, '')}/compile`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-compiler-key': KEY },
      body: JSON.stringify({ source }),
      signal: AbortSignal.timeout(25_000),
    })
    const out = await r.json().catch(() => null)
    if (!out) return json(req, { ok: false, errors: [{ line: null, message: 'The compiler did not answer. Please try again.' }] }, 502)
    return json(req, out, r.status === 503 ? 503 : 200)
  } catch {
    return json(req, { ok: false, errors: [{ line: null, message: 'The compiler is waking up or unreachable. Please try again.' }] }, 504)
  }
})
