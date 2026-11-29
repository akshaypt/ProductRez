// Finds company careers pages the collector can read (pages that list their jobs and publish schema.org JobPosting data).
//
//   node scripts/careers-discover.mjs candidates.json [out.json]
//
// candidates.json: [{ name, website?, archetype? }]. For each company it finds the site (from `website`, or by trying the usual domains and
// checking the page names the company), looks for a careers page, and keeps it only when the page lists job links AND a job page
// carries JobPosting data. It respects robots.txt and identifies itself. Results go to out.json (default: careers-found.json).
import { readFileSync, writeFileSync } from 'node:fs'

const { jsonLdPostings, careerLinks, robotsAllows } = await import('../supabase/functions/_shared/jobs/sources.ts')

const UA = 'ProductRezBot/1.0 (+https://productrez-app.vercel.app)'
const norm = (s) => s.toLowerCase().replace(/&/g, 'and').replace(/\(.*?\)/g, '').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim()
const SUFFIX = /\b(technologies|technology|group|inc|labs?|global tech|global|payments|solutions|financial|investments|worldwide|india|software|systems|consumer|r and d bangalore)\b/g

async function page(url) {
  try {
    const r = await fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(12000), headers: { 'user-agent': UA, accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.5' } })
    if (!r.ok) return null
    return { url: r.url, text: (await r.text()).slice(0, 2_000_000) }
  } catch { return null }
}

const robots = new Map()
async function allowed(url) {
  const u = new URL(url)
  if (!robots.has(u.origin)) robots.set(u.origin, fetch(`${u.origin}/robots.txt`, { signal: AbortSignal.timeout(10000), headers: { 'user-agent': UA } }).then(async (r) => (r.ok ? await r.text() : r.status === 404 ? '' : null)).catch(() => null))
  const t = await robots.get(u.origin)
  return t === null ? false : robotsAllows(t, u.pathname + u.search)
}

const hostsFor = (c) => {
  if (c.website) { try { return [new URL(c.website).hostname.replace(/^www\./, '')] } catch { /* fall through */ } }
  const n = norm(c.name), base = n.replace(SUFFIX, '').replace(/\s+/g, ' ').trim() || n
  const slugs = [...new Set([n.replace(/ /g, ''), base.replace(/ /g, ''), base.replace(/ /g, '-')])].filter((s) => s.length > 2)
  return slugs.flatMap((s) => ['com', 'in', 'io', 'co', 'ai', 'co.in'].map((t) => `${s}.${t}`))
}

async function findSite(c) {
  const key = norm(c.name).split(' ').filter((w) => w.length >= 3).sort((a, b) => b.length - a.length)[0] ?? norm(c.name)
  for (const h of hostsFor(c)) {
    const p = await page(`https://${h}/`)
    if (!p) continue
    const head = p.text.slice(0, 60000).toLowerCase()
    const title = (head.match(/<title[^>]*>([\s\S]*?)<\/title>/)?.[1] ?? '') + ' ' + (head.match(/og:site_name"[^>]*content="([^"]*)"/)?.[1] ?? '')
    if (norm(title).includes(key)) return new URL(p.url).hostname.replace(/^www\./, '')
  }
  return null
}

async function careersFor(host) {
  const root = host.split('.').slice(-2).join('.')
  const starts = [`https://${host}/careers`, `https://${host}/careers/`, `https://${host}/jobs`, `https://${host}/careers/jobs`, `https://${host}/company/careers`, `https://${host}/about/careers`, `https://careers.${root}/`, `https://jobs.${root}/`, `https://${host}/sitemap.xml`]
  for (const u of starts) {
    if (!(await allowed(u))) continue
    const p = await page(u)
    if (!p || p.text.length < 500) continue
    const anyJob = careerLinks(p.text.replace(/product/gi, 'product'), p.url).length // product-ish links
    // job-like links of any kind (a listing page, not a product-only one), to test a sample detail page for JobPosting data
    const all = [...p.text.matchAll(/<a\b[^>]*?href=["']([^"'#][^"']*)["']/gi)].map((m) => { try { return new URL(m[1].replace(/&amp;/g, '&'), p.url) } catch { return null } })
      .filter((x) => x && /^https?:$/.test(x.protocol) && x.hostname.endsWith(root) && /(job|opening|position|vacanc|requisition|career)s?\//i.test(x.pathname) && x.pathname.split('/').filter(Boolean).length >= 2)
    const uniq = [...new Set(all.map((x) => x.toString()))]
    let postings = jsonLdPostings(p.text).length
    for (const link of uniq.slice(0, 4)) {
      if (postings) break
      if (!(await allowed(link))) continue
      const d = await page(link)
      if (d) postings += jsonLdPostings(d.text).length
    }
    if (postings > 0 && uniq.length >= 3) return { start: p.url, jobLinks: uniq.length, productLinks: anyJob, jobPostingData: true }
  }
  return null
}

const [file, outFile = 'careers-found.json'] = process.argv.slice(2)
if (!file) { console.error('usage: node scripts/careers-discover.mjs candidates.json [out.json]'); process.exit(2) }
const cands = JSON.parse(readFileSync(file, 'utf8'))
const found = [], noSite = [], noCareers = []
let next = 0, done = 0
await Promise.all(Array.from({ length: 10 }, async () => {
  while (next < cands.length) {
    const c = cands[next++]
    const host = await findSite(c)
    if (!host) noSite.push(c.name)
    else {
      const r = await careersFor(host)
      if (r) found.push({ name: c.name, host, archetype: c.archetype ?? 'scaleup', ...r })
      else noCareers.push(c.name)
    }
    if (++done % 25 === 0) console.error(`  ${done}/${cands.length}: ${found.length} usable careers pages`)
  }
}))
writeFileSync(outFile, JSON.stringify(found, null, 1))
for (const f of found) console.log(`${f.name.padEnd(28)} ${f.start}  (${f.jobLinks} job links, ${f.productLinks} product)`)
console.log(`\n${found.length} usable careers pages of ${cands.length}. Site not found: ${noSite.length}. Site found, careers page not readable (no job links with JobPosting data, JS-only, or robots.txt disallows): ${noCareers.length}.`)
