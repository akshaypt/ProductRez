// Manages the list of company job boards the collector reads (supabase/job-sources/companies.json).
//
//   node scripts/job-sources.mjs check                       validate the file (no network)
//   node scripts/job-sources.mjs probe [id ...]              check each board answers and has roles (all, or just the ids given)
//   node scripts/job-sources.mjs suggest "<Company>"          look for the company's Greenhouse / Lever / Ashby board and show what it finds
//   node scripts/job-sources.mjs add <ats> <token> "<Name>" <archetype>   probe a board, then add it to the file
//   node scripts/job-sources.mjs sql                         print an idempotent SQL upsert of the whole list
//   node scripts/job-sources.mjs sync                        upsert the list into the database (needs SUPABASE_ACCESS_TOKEN)
//
// Adding a company is one line in the JSON file (or the `add` command), then `sync`. See docs/job-sources.md.
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const FILE = fileURLToPath(new URL('../supabase/job-sources/companies.json', import.meta.url))
const PROJECT_REF = process.env.SUPABASE_PROJECT_REF || 'wsoahtpfjuihyyjorqwu'
export const ATS = ['greenhouse', 'lever', 'ashby']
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
    if (!c.token || /[^\w.-]/.test(c.token)) problems.push(`${where}: token missing or has odd characters`)
    if (!c.name) problems.push(`${where}: name missing`)
    if (!ARCHETYPES.includes(c.archetype)) problems.push(`${where}: archetype must be one of ${ARCHETYPES.join(', ')}`)
    if (typeof c.active !== 'boolean') problems.push(`${where}: active must be true or false`)
    if (seen.has(c.id)) problems.push(`${where}: duplicate id`)
    seen.add(c.id)
  }
  return problems
}

const boardUrl = (c) =>
  c.ats === 'greenhouse' ? `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(c.token)}/jobs`
  : c.ats === 'lever' ? `https://api.lever.co/v0/postings/${encodeURIComponent(c.token)}?mode=json`
  : `https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(c.token)}`

/** Asks the board for its open roles. Returns { ok, count, error }. */
export async function probe(c) {
  try {
    const res = await fetch(boardUrl(c), { signal: AbortSignal.timeout(20000), headers: { 'user-agent': 'ProductRezBot/1.0', accept: 'application/json' } })
    if (!res.ok) return { ok: false, count: 0, error: `HTTP ${res.status}` }
    const j = await res.json()
    const count = Array.isArray(j) ? j.length : (j?.jobs?.length ?? 0)
    return { ok: true, count }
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
    console.error('commands: check | probe [id...] | suggest "<Company>" | add <ats> <token> "<Name>" [archetype] | sql | sync')
    process.exit(2)
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main()
