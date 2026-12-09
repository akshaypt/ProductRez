// @ts-nocheck - Deno runtime
// Builds the daily @pmjobsdaily Telegram post from rows of `jobs`. Pure functions, tested in telegram_test.ts.

export type Market = 'india' | 'us'
export type JobRow = {
  id: string; title: string; company: string; location: string | null; work_mode: string | null
  url: string; salary_min: number | string | null; salary_max: number | string | null; salary_currency: string | null
}

// Job boards and click trackers rank after the employer's own site. Form links are never posted (they look like scams in a feed).
const AGGREGATORS = /himalayas\.app|remoteok\.com|adzuna\.|hirist\.|naukri\.|indeed\.|linkedin\.com|appcast\.io/i
const BLOCKED = /docs\.google\.com\/forms|forms\.gle|typeform\.com|bit\.ly/i

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
/** Brand rule: no em or en dashes anywhere in what we publish. */
export const noDashes = (s: string) => s.replace(/\s*[–—]\s*/g, ', ').replace(/\s+/g, ' ').trim()

/** First place in a location string like "San Francisco, CA • New York, NY • United States". */
export function shortLocation(loc: string | null): string {
  if (!loc) return ''
  const first = loc.split(/[•|;]/)[0].trim()
  return first.split(',').map((p) => p.trim()).filter(Boolean).slice(0, 2).join(', ')
}

/** Posted base salary in USD thousands, as stored in `jobs`. Other currencies are not shown. */
export function salaryText(j: JobRow): string {
  const lo = Number(j.salary_min), hi = Number(j.salary_max)
  if (!j.salary_min || !Number.isFinite(lo) || lo <= 0) return ''
  if ((j.salary_currency ?? 'USD') !== 'USD') return ''
  return hi && hi > lo ? `$${Math.round(lo)}k to $${Math.round(hi)}k` : `$${Math.round(lo)}k`
}

/** Pick up to n roles: one per company, employer links before job-board links, US roles with a posted salary first. */
export function pickJobs(rows: JobRow[], market: Market, n = 5): JobRow[] {
  const score = (j: JobRow) => (AGGREGATORS.test(j.url) ? 2 : 0) + (market === 'us' && !salaryText(j) ? 1 : 0)
  const sorted = rows.map((j, i) => ({ j, i })).sort((a, b) => score(a.j) - score(b.j) || a.i - b.i).map((x) => x.j)
  const seen = new Set<string>(), out: JobRow[] = []
  for (const j of sorted) {
    const k = j.company.trim().toLowerCase()
    if (seen.has(k) || !/^https:\/\//.test(j.url) || BLOCKED.test(j.url)) continue
    seen.add(k); out.push(j)
    if (out.length >= n) break
  }
  return out
}

export function siteLink(market: Market, day: string): string {
  return `https://productrez.com/jobs?utm_source=telegram&utm_medium=social&utm_campaign=jobsdrop&utm_content=${day}-tg-${market === 'us' ? 'us' : 'in'}`
}

const MODE: Record<string, string> = { remote: 'Remote', hybrid: 'Hybrid', onsite: 'On-site' }

/** Telegram HTML message. `day` is YYYY-MM-DD in IST. */
export function buildMessage(jobs: JobRow[], market: Market, day: string): string {
  const label = new Date(`${day}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' })
  const head = market === 'us' ? `🇺🇸 <b>${jobs.length} new PM roles in the US</b> · ${label}` : `🇮🇳 <b>${jobs.length} new PM roles in India</b> · ${label}`
  const lines = jobs.map((j, i) => {
    const meta = [shortLocation(j.location), MODE[j.work_mode ?? ''] ?? '', salaryText(j)].filter(Boolean).join(' · ')
    return `${i + 1}. <b>${esc(noDashes(j.title))}</b> at ${esc(noDashes(j.company))}\n${esc(meta)}\n<a href="${esc(j.url)}">Apply on the company site</a>`
  })
  const foot = [
    market === 'us' && jobs.some((j) => salaryText(j)) ? 'Ranges are base salary as posted by each employer.' : '',
    `More PM roles, ranked by how well they fit your resume:\n${siteLink(market, day)}`,
  ].filter(Boolean).join('\n\n')
  return `${head}\n\n${lines.join('\n\n')}\n\n${foot}`
}
