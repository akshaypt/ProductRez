// @ts-nocheck - Deno runtime
import { adminClient, safeEqual } from '../_shared/http.ts'
import { buildMessage, pickJobs } from '../_shared/telegram.ts'

// Posts the daily PM jobs drop to the public Telegram channel (TELEGRAM_CHANNEL, e.g. @pmjobsdaily) through a bot that is an
// admin there (TELEGRAM_BOT_TOKEN). Started by pg_cron twice a day: India at 10:30 IST, US at 21:45 IST (11:15 New York in winter).
// Auth is the same shared cron secret the scraper uses. Each role is posted once ever (telegram_posts). Body:
//   { "market": "india" | "us", "count"?: 5, "dryRun"?: true }   dryRun returns the message without sending or recording it.
const MIN_ROLES = 3
const LOOKBACK_HOURS = 36

const istDay = () => new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10)

Deno.serve(async (req) => {
  const secret = Deno.env.get('CRON_SECRET') ?? ''
  if (!secret || !safeEqual(secret, req.headers.get('x-cron-secret') ?? '')) return new Response('forbidden', { status: 403 })

  const body = await req.json().catch(() => ({}))
  const market = body.market === 'us' ? 'us' : body.market === 'india' ? 'india' : null
  if (!market) return Response.json({ error: 'market must be india or us' }, { status: 400 })
  const count = Math.min(Math.max(Number(body.count) || 5, 1), 8)
  const dryRun = body.dryRun === true

  const sb = adminClient()
  const since = new Date(Date.now() - LOOKBACK_HOURS * 3600_000).toISOString()
  const { data: rows, error } = await sb.from('jobs')
    .select('id,title,company,location,work_mode,url,salary_min,salary_max,salary_currency')
    .eq('is_active', true).eq('market', market).gte('first_seen_at', since)
    .order('first_seen_at', { ascending: false }).limit(200)
  if (error) return Response.json({ error: error.message }, { status: 500 })

  const ids = (rows ?? []).map((r) => r.id)
  const { data: done } = ids.length ? await sb.from('telegram_posts').select('job_id').in('job_id', ids) : { data: [] }
  const posted = new Set((done ?? []).map((r) => r.job_id))
  const jobs = pickJobs((rows ?? []).filter((r) => !posted.has(r.id)), market, count)
  if (jobs.length < MIN_ROLES) return Response.json({ skipped: true, reason: `only ${jobs.length} new roles` })

  const day = istDay()
  const text = buildMessage(jobs, market, day)
  if (dryRun) return Response.json({ dryRun: true, count: jobs.length, text })

  const token = Deno.env.get('TELEGRAM_BOT_TOKEN') ?? '', channel = Deno.env.get('TELEGRAM_CHANNEL') ?? ''
  if (!token || !channel) return Response.json({ error: 'TELEGRAM_BOT_TOKEN or TELEGRAM_CHANNEL not set' }, { status: 500 })
  const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ chat_id: channel, text, parse_mode: 'HTML', link_preview_options: { is_disabled: true } }),
    signal: AbortSignal.timeout(20_000),
  })
  const out = await res.json().catch(() => ({}))
  if (!res.ok || !out.ok) return Response.json({ error: 'telegram', status: res.status, description: out.description ?? '' }, { status: 502 })

  const messageId = out.result?.message_id ?? null
  await sb.from('telegram_posts').insert(jobs.map((j) => ({ job_id: j.id, market, message_id: messageId, post_day: day })))
  return Response.json({ sent: true, count: jobs.length, messageId })
})
