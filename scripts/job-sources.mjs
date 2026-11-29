// Manages the list of company job boards the collector reads (supabase/job-sources/companies.json).
//
//   node scripts/job-sources.mjs check                       validate the file (no network)
//   node scripts/job-sources.mjs probe [id ...]              check each board answers and has roles (all, or just the ids given)
//   node scripts/job-sources.mjs suggest "<Company>"          look for the company's Greenhouse / Lever / Ashby board and show what it finds
//   node scripts/job-sources.mjs discover <candidates.json> [--add]   find boards for many companies at once ([{name, website?, slug?, archetype?}]); --add writes the confirmed ones to the file
//   node scripts/job-sources.mjs add <ats> <token> "<Name>" <archetype>   probe a board, then add it to the file
//   node scripts/job-sources.mjs sql                         print an idempotent SQL upsert of the whole list
//   node scripts/job-sources.mjs sync                        upsert the list into the database (needs SUPABASE_ACCESS_TOKEN)
//
// Adding a company is one line in the JSON file (or the `add` command), then `sync`. See docs/job-sources.md.
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const FILE = fileURLToPath(new URL('../supabase/job-sources/companies.json', import.meta.url))
const PROJECT_REF = process.env.SUPABASE_PROJECT_REF || 'wsoahtpfjuihyyjorqwu'
export const ATS = ['greenhouse', 'lever', 'ashby', 'workable', 'smartrecruiters', 'recruitee', 'workday', 'careers']
export const ARCHETYPES = ['early_startup', 'scaleup', 'maang', 'enterprise']

const load = () => JSON.parse(readFileSync(FILE, 'utf8'))
const save = (d) => writeFileSync(FILE, JSON.stringify(d, null, 1) + '\n')

/** Returns a list of problems with the file; empty when it is valid. */
export function validate(data) {
  const problems = []
  const seen = new Set()
  for (const [i, c] of (data.companies ?? []).entries()) {
    const where = `companies[${i}] (${c.id ?? '?'})`
    if (c.id !== `${c.ats}:${c.token}`) problems.push(`${where}: id must be "<ats>:<token>"`)
    if (!ATS.includes(c.ats)) problems.push(`${where}: ats must be one of ${ATS.join(', ')}`)
    if (c.ats === 'careers') { if (!/^https:\/\/[^\s]+$/.test(c.token ?? '')) problems.push(`${where}: a careers token must be the https address of the careers page or sitemap`) }
    else if (!c.token || /[^\w.\/-]/.test(c.token) || (c.ats === 'workday' ? c.token.split('/').length !== 3 : c.token.includes('/'))) problems.push(`${where}: token missing or malformed (Workday tokens are tenant/wdN/site)`)
    if (!c.name) problems.push(`${where}: name missing`)
    if (!ARCHETYPES.includes(c.archetype)) problems.push(`${where}: archetype must be one of ${ARCHETYPES.join(', ')}`)
    if (typeof c.active !== 'boolean') problems.push(`${where}: active must be true or false`)
    if (seen.has(c.id)) problems.push(`${where}: duplicate id`)
    seen.add(c.id)
  }
  return problems
}

const boardUrl = (c) => {
  const t = encodeURIComponent(c.token)
  if (c.ats === 'greenhouse') return `https://boards-api.greenhouse.io/v1/boards/${t}/jobs`
  if (c.ats === 'lever') return `https://api.lever.co/v0/postings/${t}?mode=json`
  if (c.ats === 'ashby') return `https://api.ashbyhq.com/posting-api/job-board/${t}`
  if (c.ats === 'workable') return `https://apply.workable.com/api/v1/widget/accounts/${t}?details=true`
  if (c.ats === 'recruitee') return `https://${t}.recruitee.com/api/offers/`
  if (c.ats === 'smartrecruiters') return `https://api.smartrecruiters.com/v1/companies/${t}/postings?limit=1`
  if (c.ats === 'careers') return c.token
  const [tenant, dc, site] = c.token.split('/')
  return `https://${tenant}.${dc}.myworkdayjobs.com/wday/cxs/${tenant}/${site}/jobs`
}

/** Asks the board for its open roles. Returns { ok, count, error }. */
export async function probe(c) {
  try {
    const post = c.ats === 'workday'
    const res = await fetch(boardUrl(c), { method: post ? 'POST' : 'GET', body: post ? JSON.stringify({ appliedFacets: {}, limit: 1, offset: 0, searchText: 'product manager' }) : undefined, signal: AbortSignal.timeout(20000), headers: { 'user-agent': 'ProductRezBot/1.0', accept: 'application/json', ...(post ? { 'content-type': 'application/json' } : {}) } })
    if (!res.ok) return { ok: false, count: 0, error: `HTTP ${res.status}` }
    const j = await res.json()
    const count = Array.isArray(j) ? j.length : (j?.jobs?.length ?? j?.offers?.length ?? j?.totalFound ?? j?.total ?? 0)
    return { ok: true, count, json: j }
  } catch (e) {
    return { ok: false, count: 0, error: String(e?.message ?? e) }
  }
}

const norm = (s) => s.toLowerCase().replace(/&/g, 'and').replace(/\(.*?\)/g, '').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim()
/** Likely board tokens for a company name. Only a guess: always look at what `suggest` prints before adding. */
export function tokenGuesses(name) {
  const n = norm(name)
  const base = n.replace(/\b(technologies|technology|group|inc|labs?|global|payments|solutions|financial|investments|worldwide|india|software|systems)\b/g, '').replace(/\s+/g, ' ').trim() || n
  return [...new Set([n.replace(/ /g, ''), n.replace(/ /g, '-'), base.replace(/ /g, ''), base.replace(/ /g, '-')])].filter((t) => t.length > 1)
}

const PM_TITLE = /\b(product (manager|management|lead|owner)|group product manager|head of product|director,? (of )?product|vp,? (of )?product|principal product)\b/i
const titlesOf = (j) => (Array.isArray(j) ? j : (j?.jobs ?? j?.offers ?? j?.content ?? [])).map((x) => String(x.title ?? x.text ?? x.name ?? ''))
const domainLabel = (url) => { try { return new URL(url).hostname.replace(/^www\./, '').split('.')[0].toLowerCase() } catch { return null } }

/** Tokens worth trying for a candidate: from its name, its website and its slug. */
export const candidateTokens = (c) => [...new Set([...tokenGuesses(c.name), domainLabel(c.website), c.slug && norm(c.slug).replace(/ /g, '')].filter((t) => t && t.length > 1))]

/** Looks for a company's board on every platform that can be found by name. Returns the confirmed hits (right company, at least one PM role). */
export async function findBoards(c) {
  const key = norm(c.name).split(' ').filter((w) => w.length >= 3).sort((a, b) => b.length - a.length)[0] ?? norm(c.name)
  const hits = []
  for (const token of candidateTokens(c)) {
    for (const ats of ['greenhouse', 'ashby', 'lever', 'workable', 'recruitee', 'smartrecruiters']) {
      const t = ats === 'smartrecruiters' ? token.replace(/^./, (x) => x.toUpperCase()) : token
      const r = await probe({ ats, token: t })
      if (!r.ok || !r.count) continue
      const titles = titlesOf(r.json)
      const pm = titles.filter((x) => PM_TITLE.test(x)).length
      let same = JSON.stringify(Array.isArray(r.json) ? r.json.slice(0, 25) : (r.json?.jobs ?? r.json?.offers ?? r.json?.content ?? []).slice(0, 25)).toLowerCase().includes(key)
      if (ats === 'greenhouse') { try { const b = await (await fetch(`https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(t)}`, { signal: AbortSignal.timeout(15000) })).json(); same = norm(b.name ?? '').includes(key) } catch { same = false } }
      if (same && (pm > 0 || r.count >= 8)) hits.push({ name: c.name, ats, token: t, open: r.count, pm, archetype: c.archetype ?? 'scaleup' }) // the right company, with a PM role now or a real hiring team
    }
    if (hits.length) break
  }
  return hits
}

const q = (s) => `'${String(s).replace(/'/g, "''")}'`
export const toSql = (data) =>
  `insert into public.tracked_companies (id, ats, token, name, archetype, active) values\n` +
  data.companies.map((c) => `  (${q(c.id)}, ${q(c.ats)}, ${q(c.token)}, ${q(c.name)}, ${q(c.archetype)}, ${c.active})`).join(',\n') +
  `\non conflict (id) do update set ats = excluded.ats, token = excluded.token, name = excluded.name, archetype = excluded.archetype, active = excluded.active;\n`

async function main() {
  const [cmd, ...args] = process.argv.slice(2)
  const data = load()
  const problems = validate(data)
  if (cmd === 'check') {
    if (problems.length) { console.error(problems.join('\n')); process.exit(1) }
    const by = {}
    for (const c of data.companies) by[c.ats] = (by[c.ats] ?? 0) + 1
    console.log(`OK: ${data.companies.length} companies`, by)
  } else if (cmd === 'probe') {
    const list = data.companies.filter((c) => !args.length || args.includes(c.id))
    let bad = 0
    for (let i = 0; i < list.length; i += 6) {
      await Promise.all(list.slice(i, i + 6).map(async (c) => { const r = await probe(c); if (!r.ok) { bad++; console.log(`FAIL ${c.id}: ${r.error}`) } }))
    }
    console.log(bad ? `${bad} of ${list.length} boards did not answer` : `All ${list.length} boards answered`)
    process.exit(bad ? 1 : 0)
  } else if (cmd === 'suggest') {
    const name = args.join(' ')
    if (!name) { console.error('usage: suggest "<Company name>"'); process.exit(2) }
    let found = 0
    for (const token of tokenGuesses(name)) {
      for (const ats of ATS) {
        const r = await probe({ ats, token })
        if (r.ok && r.count > 0) { found++; console.log(`${ats}:${token}  ${r.count} open roles  -> check it is the right company, then: add ${ats} ${token} "${name}" <archetype>`) }
      }
    }
    if (!found) console.log('No board found under the usual names. Open the company careers page: if it is on Greenhouse, Lever or Ashby the token is in the address; otherwise it needs an adapter (docs/job-sources.md).')
  } else if (cmd === 'discover') {
    const [file, ...rest] = args
    const flag = rest.includes('--add') ? '--add' : ''
    const outFile = rest.includes('--out') ? rest[rest.indexOf('--out') + 1] : null
    const conc = Number(rest.includes('--concurrency') ? rest[rest.indexOf('--concurrency') + 1] : 12) || 12
    if (!file) { console.error('usage: discover <candidates.json> [--add]'); process.exit(2) }
    const cands = JSON.parse(readFileSync(file, 'utf8'))
    const have = new Set(data.companies.map((x) => x.id))
    const found = []
    let next = 0, done = 0
    await Promise.all(Array.from({ length: conc }, async () => {
      while (next < cands.length) {
        const c = cands[next++]
        const hits = (await findBoards(c)).filter((h) => !have.has(`${h.ats}:${h.token}`))
        found.push(...hits.slice(0, 1).map((h) => ({ ...h, origin: c.origin, archetype: c.archetype ?? h.archetype })))
        if (++done % 50 === 0) console.error(`  ${done}/${cands.length} checked, ${found.length} boards found`)
      }
    }))
    if (outFile) writeFileSync(outFile, JSON.stringify(found, null, 1))
    for (const h of found) console.log(`${h.name.padEnd(28)} ${h.ats}:${h.token}  (${h.open} open, ${h.pm} PM)`)
    console.log(`\n${found.length} new boards found for ${cands.length} companies`)
    if (flag === '--add') {
      const next2 = { ...data, companies: [...data.companies, ...found.map((h) => ({ id: `${h.ats}:${h.token}`, ats: h.ats, token: h.token, name: h.name, archetype: h.archetype, active: true }))] }
      next2.companies.sort((a, b) => a.ats.localeCompare(b.ats) || a.id.localeCompare(b.id))
      const p = validate(next2)
      if (p.length) { console.error(p.join('\n')); process.exit(1) }
      save(next2)
      console.log('Added to companies.json. Now run: node scripts/job-sources.mjs sync')
    }
  } else if (cmd === 'add') {
    const [ats, token, name, archetype = 'scaleup'] = args
    if (!ats || !token || !name) { console.error('usage: add <ats> <token> "<Name>" [archetype]'); process.exit(2) }
    const c = { id: `${ats}:${token}`, ats, token, name, archetype, active: true }
    const next = { ...data, companies: [...data.companies.filter((x) => x.id !== c.id), c] }
    const p = validate(next)
    if (p.length) { console.error(p.join('\n')); process.exit(1) }
    const r = await probe(c)
    if (!r.ok) { console.error(`That board did not answer (${r.error}). Check the token: it is the last part of the company's careers URL.`); process.exit(1) }
    next.companies.sort((a, b) => a.ats.localeCompare(b.ats) || a.id.localeCompare(b.id))
    save(next)
    console.log(`Added ${c.id}: ${r.count} open roles on its board. Now run: node scripts/job-sources.mjs sync`)
  } else if (cmd === 'sql') {
    if (problems.length) { console.error(problems.join('\n')); process.exit(1) }
    process.stdout.write(toSql(data))
  } else if (cmd === 'sync') {
    if (problems.length) { console.error(problems.join('\n')); process.exit(1) }
    const token = process.env.SUPABASE_ACCESS_TOKEN
    if (!token) { console.error('Set SUPABASE_ACCESS_TOKEN (a Supabase personal access token), or run `sql` and paste the output into the SQL editor.'); process.exit(2) }
    const res = await fetch(`https://api.supabase.com/v1/projects/${PROJECT_REF}/database/query`, { method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: JSON.stringify({ query: toSql(data) }) })
    if (!res.ok) { console.error(`Sync failed: HTTP ${res.status} ${await res.text()}`); process.exit(1) }
    console.log(`Synced ${data.companies.length} companies (${data.companies.filter((c) => c.active).length} active).`)
  } else {
    console.error('commands: check | probe [id...] | discover <file> [--add] | suggest "<Company>" | add <ats> <token> "<Name>" [archetype] | sql | sync')
    process.exit(2)
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main()
