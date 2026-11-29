// Collects fresh product-manager roles from every source and writes them to the `jobs` table, running right here instead of in the
// Supabase edge function. Same sources, same parsing, same classification (supabase/functions/_shared/jobs/sources.ts), same bookkeeping.
// Used by the daily scheduled Claude run (5:45 PM IST), which needs no device of yours and no edge function.
//
//   node scripts/scrape-local.mjs [--window 12] [--dry] [--only id,id]
//
//   --window N   keep roles posted in the last N hours (default 12, max 72: the list keeps a role for 72 hours)
//   --dry        read everything and print what would be stored, write nothing
//   --only ...   only these company ids (from supabase/job-sources/companies.json)
//
// Two steps. 1) Read every source directly (companies' own boards, open feeds). 2) Write the result to Supabase through its REST API
// with the service key, fetched with a Supabase access token (SUPABASE_ACCESS_TOKEN; in the cloud sandbox the proxy supplies it, so step 2
// is started with NODE_USE_ENV_PROXY=1; step 1 stays direct because some job sites rate-limit the shared proxy address).
// Prints one JSON summary at the end.
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const args = process.argv.slice(2)
const flag = (n) => args.includes(`--${n}`)
const opt = (n, d) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : d }
const WINDOW = Math.min(72, Math.max(1, Number(opt('window', 12)) || 12))
const DRY = flag('dry')
const ONLY = (opt('only', '') || '').split(',').filter(Boolean)
const WRITE_FILE = opt('write', null) // internal: step 2, which only writes a finished collection
const REF = process.env.SUPABASE_PROJECT_REF || 'wsoahtpfjuihyyjorqwu'
const TOKEN = process.env.SUPABASE_ACCESS_TOKEN || 'placeholder'
const UA = 'ProductRezBot/1.0 (+https://productrez-app.vercel.app)'
const CONCURRENCY = 8, TIMEOUT = 25_000, BUDGET_MS = 20 * 60_000
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

// ================================================================== step 2: write to Supabase
async function writeAll(p) {
  let svc = null
  const service = async () => {
    if (svc) return svc
    const r = await fetch(`https://api.supabase.com/v1/projects/${REF}/api-keys`, { headers: { authorization: `Bearer ${TOKEN}` } })
    if (!r.ok) throw new Error(`could not get the service key: HTTP ${r.status}`)
    const k = (await r.json()).find((x) => x.name === 'service_role' || x.type === 'secret')
    if (!k) throw new Error('no service key found')
    return (svc = k.api_key)
  }
  const rest = async (path, { method = 'POST', body, prefer } = {}) => {
    const key = await service()
    const r = await fetch(`https://${REF}.supabase.co/rest/v1/${path}`, { method, headers: { apikey: key, authorization: `Bearer ${key}`, 'content-type': 'application/json', ...(prefer ? { prefer } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) })
    const text = await r.text()
    if (!r.ok) throw new Error(`${path}: HTTP ${r.status} ${text.slice(0, 200)}`)
    return text ? JSON.parse(text) : null
  }
  const errors = [...p.errors]
  // The companies must exist in the table first (jobs.company_id points at it).
  await rest('tracked_companies?on_conflict=id', { body: p.companies, prefer: 'resolution=merge-duplicates,return=minimal' })
  for (let i = 0; i < p.rows.length; i += 100) await rest('jobs?on_conflict=id', { body: p.rows.slice(i, i + 100), prefer: 'resolution=merge-duplicates,return=minimal' })
  // Only fresh roles are read each run, so tell the table which older stored roles are still open on each board; closed ones then drop out.
  for (const t of p.touches) if (t.ids.length) await rest('rpc/touch_jobs', { body: { p_ids: t.ids, p_now: t.now } }).catch((e) => errors.push({ company: t.id, error: `touch: ${e.message}`.slice(0, 200) }))
  let fin = null
  try { fin = await rest('rpc/finish_scrape', { body: { ok_companies: p.ok, run_started: p.started } }) } catch (e) { errors.push({ company: '_cleanup', error: String(e.message).slice(0, 200) }) }
  for (const t of p.touches) await rest(`tracked_companies?id=eq.${encodeURIComponent(t.id)}`, { method: 'PATCH', body: { last_run_at: t.now, last_status: 'ok', last_job_count: t.count }, prefer: 'return=minimal' }).catch(() => {})
  for (const e of p.errors) await rest(`tracked_companies?id=eq.${encodeURIComponent(e.company)}`, { method: 'PATCH', body: { last_run_at: new Date().toISOString(), last_status: e.error.slice(0, 120) }, prefer: 'return=minimal' }).catch(() => {})
  const failed = new Set(p.errors.map((e) => e.company))
  await rest('scrape_runs', { body: { started_at: p.started, finished_at: new Date().toISOString(), companies_total: p.companies.length, companies_ok: p.ok.length, companies_failed: failed.size, jobs_seen: p.seen, jobs_stored: p.rows.length, deactivated: fin?.deactivated ?? 0, purged: fin?.purged ?? 0, partial: p.ok.length + failed.size < p.companies.length, errors: errors.slice(0, 40) }, prefer: 'return=minimal' })
  console.log(JSON.stringify({ ...p.summary, mode: 'live', deactivated: fin?.deactivated ?? 0, purged: fin?.purged ?? 0, cleanup_error: errors.find((e) => e.company === '_cleanup')?.error ?? null }, null, 1))
}

if (WRITE_FILE) {
  await writeAll(JSON.parse(readFileSync(WRITE_FILE, 'utf8')))
  process.exit(0)
}

// ================================================================== step 1: read every source
const S = await import('../supabase/functions/_shared/jobs/sources.ts')
const { fetchBoard, normalize, enrich, needsDetail, keepFor, toRow, boardIds, robotsAllows, normalizeHimalayas, normalizeRemoteOk, himalayasUrl, REMOTEOK_URL } = S

const companies = JSON.parse(readFileSync(fileURLToPath(new URL('../supabase/job-sources/companies.json', import.meta.url)), 'utf8')).companies
  .filter((c) => c.active && (!ONLY.length || ONLY.includes(c.id)))

/** One request, retried with a pause when a site asks us to slow down (429) or is briefly unavailable. */
async function getJson(url, init) {
  for (let attempt = 0; ; attempt++) {
    const r = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT), method: init?.method, body: init?.body, headers: { 'user-agent': UA, accept: 'application/json', ...(init?.headers ?? {}) } })
    if (r.ok) return r.json()
    if ([429, 502, 503, 504].includes(r.status) && attempt < 4) {
      const wait = Number(r.headers.get('retry-after')) * 1000 || 1500 * 2 ** attempt
      await sleep(Math.min(wait, 20_000) + Math.random() * 500)
      continue
    }
    throw new Error(`HTTP ${r.status}`)
  }
}
const robots = new Map()
const careersIo = {
  async getText(url) {
    const r = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT), headers: { 'user-agent': UA, accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.5' } })
    if (!r.ok) throw new Error(`HTTP ${r.status}`)
    return (await r.text()).slice(0, 2_000_000)
  },
  async allowed(url) {
    const u = new URL(url)
    if (!robots.has(u.origin)) robots.set(u.origin, fetch(`${u.origin}/robots.txt`, { signal: AbortSignal.timeout(10_000), headers: { 'user-agent': UA } }).then(async (r) => (r.ok ? await r.text() : r.status === 404 || r.status === 410 ? '' : null)).catch(() => null))
    const t = await robots.get(u.origin)
    return t === null ? false : robotsAllows(t, u.pathname + u.search)
  },
}

const started = new Date()
const ok = [], errors = [], rows = new Map(), touches = []
let seen = 0

async function work(queue) {
  while (queue.length) {
    if (Date.now() - started.getTime() > BUDGET_MS) return
    const c = queue.shift()
    try {
      const now = new Date()
      const json = await fetchBoard(c, getJson, careersIo)
      seen += Array.isArray(json) ? json.length : (json?.jobs?.length ?? json?.offers?.length ?? json?.content?.length ?? json?.jobPostings?.length ?? 0)
      const raw = normalize(c.ats, json, keepFor(now, WINDOW), c.token, now)
      if (needsDetail(c.ats)) for (const r of raw) { try { await enrich(c, r, (u) => getJson(u)) } catch { /* keep the role without a description */ } }
      const mine = raw.map((r) => toRow(r, c, now, WINDOW)).filter(Boolean)
      for (const r of mine) rows.set(r.id, r)
      touches.push({ id: c.id, ids: boardIds(c.ats, json, c.token), count: mine.length, now: now.toISOString() })
      ok.push(c.id)
    } catch (e) {
      errors.push({ company: c.id, error: String(e?.message ?? e).slice(0, 200) })
    }
  }
}
// Workday rate-limits quickly, so it gets two workers; everything else shares eight.
const wdQueue = companies.filter((c) => c.ats === 'workday'), otherQueue = companies.filter((c) => c.ats !== 'workday')
await Promise.all([...Array.from({ length: 2 }, () => work(wdQueue)), ...Array.from({ length: CONCURRENCY }, () => work(otherQueue))])

// Open feeds: roles from companies that are not on our list.
const feeds = {}
async function feed(name, run) {
  feeds[name] = { stored: 0 }
  try {
    const now = new Date()
    // Skip companies we already read from their own job board: that copy links straight to the employer.
    const key = (v) => v.toLowerCase().replace(/[^a-z0-9]/g, '')
    const ours = new Set(companies.map((c) => key(c.name)))
    const mine = (await run(now)).filter((r) => !ours.has(key(r.company))).map((r) => toRow(r, { id: name, ats: name, token: 'feed', name: r.company, archetype: null }, now, WINDOW)).filter(Boolean)
    for (const r of mine) rows.set(r.id, r)
    feeds[name].stored = mine.length
  } catch (e) { feeds[name].error = String(e?.message ?? e).slice(0, 160) }
}
if (!ONLY.length) {
  await feed('himalayas', async (now) => { const out = []; for (let p = 1; p <= 3; p++) { const j = await getJson(himalayasUrl(p)); out.push(...normalizeHimalayas(j, keepFor(now, WINDOW))); if ((j?.jobs?.length ?? 0) < 20) break } return out })
  await feed('remoteok', async (now) => normalizeRemoteOk(await getJson(REMOTEOK_URL), keepFor(now, WINDOW)))
}

const list = [...rows.values()]
const summary = {
  mode: DRY ? 'dry run (nothing written)' : 'live', window_hours: WINDOW, started: started.toISOString(),
  companies_total: companies.length, companies_ok: ok.length, companies_failed: errors.length, jobs_seen: seen, roles_found: list.length,
  by_source: list.reduce((a, r) => ((a[r.source] = (a[r.source] ?? 0) + 1), a), {}), feeds, failed: errors.slice(0, 15),
}
if (DRY) {
  summary.sample = list.slice(0, 8).map((r) => `${r.company} | ${r.title} | ${r.location} | ${r.market} | ${r.source}`)
  console.log(JSON.stringify(summary, null, 1))
  process.exit(0)
}

// ================================================================== hand over to step 2
const file = join(mkdtempSync(join(tmpdir(), 'scrape-')), 'result.json')
writeFileSync(file, JSON.stringify({ started: started.toISOString(), seen, ok, errors, rows: list, touches, summary, companies: companies.map(({ id, ats, token, name, archetype }) => ({ id, ats, token, name, archetype })) }))
const w = spawnSync(process.execPath, [fileURLToPath(import.meta.url), '--write', file], { stdio: 'inherit', env: { ...process.env, ...(process.env.HTTPS_PROXY ? { NODE_USE_ENV_PROXY: '1' } : {}), NODE_NO_WARNINGS: '1' } })
process.exit(w.status ?? 1)
