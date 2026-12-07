// @ts-nocheck - Deno runtime
import Anthropic from 'npm:@anthropic-ai/sdk@1.14.0'
import { adminClient, cors, hasAccess, json, requireUser } from '../_shared/http.ts'
import { BULLET_SYSTEM, PROMPT_VERSION, SCHEMA, SUMMARY_SYSTEM } from '../_shared/rewritePrompts.ts'
import { cleanBullet, cleanSummary } from '../_shared/rewritePost.ts'

const MODEL = Deno.env.get('ANTHROPIC_MODEL') ?? 'claude-haiku-5-5'
// AI rewrites a person can request per rolling 24 hours. Repeats of text already rewritten are free.
const DAILY_CAP = Number(Deno.env.get('REWRITE_DAILY_CAP') ?? '40')

async function sha256(s: string) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

const clip = (v: unknown, n: number) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n)

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors(req) })
  const { sb, user } = await requireUser(req)
  if (!user) return json(req, { error: 'unauthenticated' }, 401)
  if (!(await hasAccess(sb, user.id))) return json(req, { error: 'paywall' }, 402)

  const key = Deno.env.get('ANTHROPIC_API_KEY')
  if (!key) return json(req, { error: 'ai_not_configured' }, 503)

  const body = await req.json().catch(() => ({}))
  const kind = body.kind === 'summary' ? 'summary' : 'bullet'
  const text = clip(body.kind === 'summary' ? body.text : (body.bullet ?? body.text), kind === 'summary' ? 900 : 600)
  const role = clip(body.role, 120)
  const level = clip(body.level, 20)

  let system: string
  let userMsg: string
  let source: string
  if (kind === 'bullet') {
    if (text.length < 8) return json(req, { error: 'bullet_too_short' }, 400)
    system = BULLET_SYSTEM
    userMsg = `Role: ${role || 'Product manager'}\nLevel: ${level || 'unknown'}\n<original>${text}</original>`
    source = text
  } else {
    const c = body.context ?? {}
    const roles = (Array.isArray(c.roles) ? c.roles : []).slice(0, 5).map((r) => clip(r, 120)).filter(Boolean)
    const highlights = (Array.isArray(c.highlights) ? c.highlights : []).slice(0, 4).map((h) => clip(h, 240)).filter(Boolean)
    if (!text && !roles.length) return json(req, { error: 'summary_empty' }, 400)
    const years = clip(c.years, 20)
    const ctx = [
      years && `Years of experience: ${years}`,
      `Headline: ${clip(c.headline, 120) || 'none'}`,
      `Roles: ${roles.join('; ') || 'none'}`,
      `Highlights: ${highlights.join(' | ') || 'none'}`,
      `Skills: ${clip(c.skills, 300) || 'none'}`,
      `Current summary: ${text || 'none'}`,
    ].filter(Boolean).join('\n')
    system = SUMMARY_SYSTEM
    userMsg = `Level: ${level || 'unknown'}\n<context>${ctx}</context>`
    source = ctx
  }

  const admin = adminClient()
  const cacheKey = await sha256(`${PROMPT_VERSION}|${MODEL}|${kind}|${userMsg}`)

  // Same text asked again: return the saved rewrite
  const { data: hit } = await admin.from('bullet_rewrites').select('options').eq('user_id', user.id).eq('key', cacheKey).maybeSingle()
  if (hit) return json(req, { text: Array.isArray(hit.options) ? hit.options[0] : hit.options, cached: true })

  const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString()
  const { count } = await admin.from('bullet_rewrites').select('id', { count: 'exact', head: true }).eq('user_id', user.id).gte('created_at', since)
  if ((count ?? 0) >= DAILY_CAP) return json(req, { error: 'daily_limit', message: `You’ve used today’s ${DAILY_CAP} AI rewrites. They reset within 24 hours.` }, 429)

  const client = new Anthropic({ apiKey: key, maxRetries: 1, timeout: 30_000 })
  let out = ''
  try {
    const res = await client.messages.create({
      model: MODEL,
      max_tokens: 1024,
      // Low effort keeps thinking short: output tokens are most of the cost
      output_config: { effort: 'low', format: { type: 'json_schema', schema: SCHEMA } },
      system,
      messages: [{ role: 'user', content: userMsg }],
    })
    if (res.stop_reason === 'refusal') return json(req, { error: 'ai_refused' }, 422)
    // Thinking blocks come first; the answer is the text block
    const raw = res.content.find((b) => b.type === 'text')?.text ?? ''
    const text0 = String(JSON.parse(raw).text ?? '')
    out = kind === 'bullet' ? cleanBullet(text0, source) : cleanSummary(text0, source)
    console.log(JSON.stringify({ ev: 'rewrite', kind, in: res.usage.input_tokens, out: res.usage.output_tokens, stop: res.stop_reason }))
  } catch (e) {
    if (e instanceof Anthropic.RateLimitError) return json(req, { error: 'ai_busy' }, 503)
    if (e instanceof Anthropic.AuthenticationError) return json(req, { error: 'ai_not_configured' }, 503)
    if (e instanceof Anthropic.APIError) {
      console.error('anthropic', e.status, e.message)
      return json(req, { error: 'ai_error' }, 502)
    }
    console.error('rewrite', String(e))
    return json(req, { error: 'ai_parse' }, 502)
  }
  if (!out) return json(req, { error: 'ai_parse' }, 502)

  await admin.from('bullet_rewrites').upsert({ user_id: user.id, key: cacheKey, options: [out] }, { onConflict: 'user_id,key' })
  return json(req, { text: out })
})
