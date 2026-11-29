// @ts-nocheck - Deno runtime
import { adminClient, safeEqual } from '../_shared/http.ts'
import { robotsAllows, adzunaAllowed, ADZUNA_COUNTRIES, adzunaUrl, boardIds, enrich, fetchBoard, himalayasUrl, keepFor, needsDetail, normalize, normalizeAdzuna, normalizeHimalayas, normalizeRemoteOk, REMOTEOK_URL, toRow } from '../_shared/jobs/sources.ts'

// Daily job ingestion, started by pg_cron (see the migration that schedules it). It reads each tracked company's public
// job board (Greenhouse, Lever or Ashby), keeps fresh product-manager roles in the US, India and remote-global markets,
// categorises them with the ATS engine, and stores them in `jobs`. Auth is a shared secret, like the Razorpay webhook uses a signature.
// A run collects only roles posted in the last 9 hours (runs are at 9:00 AM and 6:00 PM IST). Roles then stay listed for 72 hours
// after posting: that cut-off is in the database (see FEED_WINDOW_HOURS in the ATS engine), not here.
const DEFAULT_WINDOW_HOURS = 9
const CONCURRENCY = 8
const FETCH_TIMEOUT_MS = 25_000
const BUDGET_MS = 115_000 // stop starting new boards before the platform's wall-clock limit

const HEADERS = { 'user-agent': 'ProductRezBot/1.0 (+https://productrez-app.vercel.app)', accept: 'application/json' }

/** Company careers pages: plain GETs of public pages, as ProductRezBot, and only where the site's robots.txt allows it. */
const robotsCache = new Map<string, Promise<string | null>>() // origin -> robots.txt text, '' when the site has none, null when it could not be read
const careersIo = {
  async getText(url: string) {
    const res = await fetch(url, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS), headers: { 'user-agent': HEADERS['user-agent'], accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.5' } })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    return (await res.text()).slice(0, 2_000_000)
  },
  async allowed(url: string) {
    const u = new URL(url)
    if (!robotsCache.has(u.origin)) {
      robotsCache.set(u.origin, fetch(`${u.origin}/robots.txt`, { signal: AbortSignal.timeout(10_000), headers: { 'user-agent': HEADERS['user-agent'] } })
        .then(async (r) => (r.ok ? (await r.text()).slice(0, 500_000) : r.status === 404 || r.status === 410 ? '' : null)).catch(() => null))
    }
    const txt = await robotsCache.get(u.origin)
    return txt === null ? false : robotsAllows(txt ?? '', u.pathname + u.search)
  },
}

/** GET (or POST, for Workday) a public board address and return parsed JSON. */
async function getJson(url: string, init?: { method: string; body: string; headers: Record<string, string> }) {
  const res = await fetch(url, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS), method: init?.method, body: init?.body, headers: { ...HEADERS, ...(init?.headers ?? {}) } })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  return res.json()
}

Deno.serve(async (req) => {
  const secret = Deno.env.get('CRON_SECRET') ?? ''
  if (!secret || !safeEqual(secret, req.headers.get('x-cron-secret') ?? '')) return new Response('forbidden', { status: 403 })

  const started = new Date()
  const admin = adminClient()
  const body = await req.json().catch(() => ({}))
  // A manual run can look further back (up to the 72-hour retention), e.g. to refill the list: {"windowHours": 72}
  const WINDOW_HOURS = Math.min(72, Math.max(1, Number(body.windowHours) || DEFAULT_WINDOW_HOURS))

  // Adzuna runs as its own job ({"adzunaOnly": true}, noon IST on weekdays), apart from everything else: the boards and the open feeds
  // never wait for it, and if Adzuna stops, nothing else changes. Its free trial allows 25 calls a month, so it makes at most one call a
  // day, India only, and each call is logged first so a failure still counts.
  if (body.adzunaOnly === true) {
    const azId = Deno.env.get('ADZUNA_APP_ID'), azKey = Deno.env.get('ADZUNA_APP_KEY')
    const out: { enabled: boolean; stored: number; skipped?: string; error?: string } = { enabled: !!(azId && azKey), stored: 0 }
    if (azId && azKey) {
      try {
        const now = new Date()
        const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString()
        const { count } = await admin.from('feed_calls').select('*', { count: 'exact', head: true }).eq('feed', 'adzuna').gte('called_at', monthStart)
        const { data: last } = await admin.from('feed_calls').select('called_at').eq('feed', 'adzuna').order('called_at', { ascending: false }).limit(1)
        const since = last?.[0] ? (now.getTime() - new Date(last[0].called_at).getTime()) / 3_600_000 : null
        const gate = adzunaAllowed(now, count ?? 0, since)
        if (!gate.ok) out.skipped = gate.why
        else {
          await admin.from('feed_calls').insert({ feed: 'adzuna' })
          const hours = gate.monday ? 72 : 24 // Monday's call also covers the weekend
          const json = await getJson(adzunaUrl('in', 1, azId, azKey, gate.monday ? 4 : 2))
          const raw = normalizeAdzuna(json, keepFor(now, hours), 'in')
          // Skip companies we already read straight from their own job board: that copy links to the employer, this one only to Adzuna.
      const key = (v: string) => v.toLowerCase().replace(/[^a-z0-9]/g, '')
      const { data: own } = await admin.from('tracked_companies').select('name')
      const ours = new Set((own ?? []).map((c: { name: string }) => key(c.name)))
      const rows = raw.filter((r) => !ours.has(key(r.company))).map((r) => toRow(r, { id: 'adzuna', ats: 'adzuna' as any, token: 'in', name: r.company, archetype: null }, now, hours)).filter(Boolean)
          if (rows.length) { const { error: e } = await admin.from('jobs').upsert(rows, { onConflict: 'id' }); if (e) throw new Error(e.message); out.stored = rows.length }
        }
      } catch (e) { out.error = String(e?.message ?? e).slice(0, 160) }
    }
    return new Response(JSON.stringify({ adzuna: out }), { headers: { 'content-type': 'application/json' } })
  }
  let q = admin.from('tracked_companies').select('id, ats, token, name, archetype').eq('active', true).neq('ats', 'careers') // careers pages are read page by page, too slow for this function: the daily Claude run reads them
    .order('last_run_at', { ascending: true, nullsFirst: true }) // least recently read first, so a run that stops early picks up where the last one left off
  if (Array.isArray(body.companies) && body.companies.length) q = q.in('id', body.companies)
  const { data: all, error } = await q
  // A run can take one share of the boards ({"shards": 4, "shard": 0..3}): the function has limited memory, so the full list is read in parts.
  const shards = Math.max(1, Number(body.shards) || 1), shard = Number(body.shard) || 0
  const slot = (id: string) => { let h = 5381; for (const ch of id) h = ((h << 5) + h + ch.charCodeAt(0)) >>> 0; return h % shards }
  const companies = (all ?? []).filter((c: { id: string }) => slot(c.id) === shard)
  if (error) return new Response(JSON.stringify({ error: error.message }), { status: 500 })

  const ok: string[] = []
  const errors: { company: string; error: string }[] = []
  let seen = 0, stored = 0, partial = false
  let next = 0

  const work = async () => {
    while (next < companies.length) {
      if (Date.now() - started.getTime() > BUDGET_MS) { partial = true; return }
      const c = companies[next++]
      try {
        const now = new Date()
        const json = await fetchBoard(c, getJson, careersIo)
        seen += Array.isArray(json) ? json.length : ((json as any)?.jobs?.length ?? (json as any)?.offers?.length ?? (json as any)?.content?.length ?? (json as any)?.jobPostings?.length ?? (json as any)?.jobs?.length ?? 0)
        // Filter by title and date before touching any text: most postings are not fresh product-manager roles.
        const raw = normalize(c.ats, json, keepFor(now, WINDOW_HOURS), c.token, now)
        if (needsDetail(c.ats)) {
          for (const r of raw) {
            try { await enrich(c, r, (u) => getJson(u)) } catch { /* keep the role without a description rather than lose it */ }
          }
        }
        const byId = new Map<string, unknown>() // a board can list the same role twice; one row per id
        for (const r of raw) { const row = toRow(r, c, now, WINDOW_HOURS); if (row) byId.set(row.id, row) }
        const rows = [...byId.values()]
        for (let i = 0; i < rows.length; i += 100) {
          const { error: e } = await admin.from('jobs').upsert(rows.slice(i, i + 100), { onConflict: 'id' })
          if (e) throw new Error(`save failed: ${e.message}`)
        }
        stored += rows.length
        // Roles from earlier runs are not collected again, so mark the ones still open on the board as seen. Closed ones then drop out.
        const open = boardIds(c.ats, json, c.token)
        if (open.length) { const { error: te } = await admin.rpc('touch_jobs', { p_ids: open, p_now: now.toISOString() }); if (te) throw new Error(`touch failed: ${te.message}`) }
        ok.push(c.id)
        await admin.from('tracked_companies').update({ last_run_at: now.toISOString(), last_status: 'ok', last_job_count: rows.length }).eq('id', c.id)
      } catch (e) {
        errors.push({ company: c.id, error: String(e?.message ?? e).slice(0, 200) })
        await admin.from('tracked_companies').update({ last_run_at: new Date().toISOString(), last_status: String(e?.message ?? e).slice(0, 120) }).eq('id', c.id)
      }
    }
  }
  await Promise.all(Array.from({ length: CONCURRENCY }, work))

  // Job feeds that list many companies, for roles outside the boards above. Himalayas and Remote OK are free and need no key;
  // Adzuna (a licensed search API) switches on only when its keys are set. Each feed is independent: one failing never stops the others.
  const feeds: Record<string, { stored: number; error?: string; skipped?: string }> = {}
  const store = async (feed: string, token: string, raw: any[], now: Date) => { // eslint-disable-line @typescript-eslint/no-explicit-any
    // A company we already read from its own job board is skipped here: that copy links straight to the employer.
    const key = (v: string) => v.toLowerCase().replace(/[^a-z0-9]/g, '')
    const ours = new Set((companies ?? []).map((c: { name: string }) => key(c.name)))
    const rows = raw.filter((r) => !ours.has(key(r.company))).map((r) => toRow(r, { id: feed, ats: feed as any, token, name: r.company, archetype: null }, now, WINDOW_HOURS)).filter(Boolean)
    if (rows.length) { const { error: e } = await admin.from('jobs').upsert(rows, { onConflict: 'id' }); if (e) throw new Error(e.message); feeds[feed].stored += rows.length }
  }
  const runFeed = async (feed: string, fn: (now: Date) => Promise<void>) => {
    feeds[feed] = { stored: 0 }
    try { await fn(new Date()) } catch (e) { feeds[feed].error = String(e?.message ?? e).slice(0, 160) }
  }
  if (shard === 0) await runFeed('himalayas', async (now) => {
    for (let page = 1; page <= 3; page++) {
      const json = await getJson(himalayasUrl(page))
      await store('himalayas', 'feed', normalizeHimalayas(json, keepFor(now, WINDOW_HOURS)), now)
      if ((json?.jobs?.length ?? 0) < 20) break
    }
  })
  if (shard === 0) await runFeed('remoteok', async (now) => store('remoteok', 'feed', normalizeRemoteOk(await getJson(REMOTEOK_URL), keepFor(now, WINDOW_HOURS)), now))
  // Close postings that disappeared from boards we read successfully, and clear anything past the window.
  const { data: fin, error: finErr } = await admin.rpc('finish_scrape', { ok_companies: ok, run_started: started.toISOString() })
  if (finErr) errors.push({ company: '_cleanup', error: `finish_scrape: ${finErr.message}`.slice(0, 200) }) // never let the clean-up fail silently again
  const summary = {
    companies_total: companies.length, companies_ok: ok.length, companies_failed: errors.length, jobs_seen: seen, jobs_stored: stored,
    deactivated: fin?.deactivated ?? 0, purged: fin?.purged ?? 0, partial,
  }
  const extra = { feeds }
  await admin.from('scrape_runs').insert({ started_at: started.toISOString(), finished_at: new Date().toISOString(), ...summary, errors: errors.slice(0, 40) })
  return new Response(JSON.stringify({ ...summary, ...extra, ms: Date.now() - started.getTime(), failed: errors.slice(0, 10) }), { headers: { 'content-type': 'application/json' } })
})
