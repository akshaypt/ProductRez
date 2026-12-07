// Job-board adapters: turn Greenhouse, Lever, Ashby, Workable, SmartRecruiters, Recruitee and Workday public postings into classified rows for the `jobs` table.
// Pure functions only (no network, no Deno APIs) so they run in the edge function, in scripts and in the tests alike.
// The categorisation itself lives in the ATS engine: packages/ats-engine-v2/src/engine/jobs.ts.
import { classifyJob, FEED_WINDOW_HOURS, isProductManagerTitle } from '../../../../packages/ats-engine-v2/src/engine/jobs.ts'

export type Ats = 'greenhouse' | 'lever' | 'ashby' | 'workable' | 'smartrecruiters' | 'recruitee' | 'workday' | 'careers'
export const PLATFORMS: Ats[] = ['greenhouse', 'lever', 'ashby', 'workable', 'smartrecruiters', 'recruitee', 'workday', 'careers']

/** Where a stored role came from: a company board (Ats) or an open job feed that lists many companies. */
export type Feed = 'adzuna' | 'himalayas' | 'remoteok'
export type Source = Ats | Feed
export const FEEDS: Feed[] = ['adzuna', 'himalayas', 'remoteok']
/** What it takes to read a board: the platform and the company's token on it. */
export type BoardCo = { ats: Ats; token: string }

export interface Company {
  id: string // "greenhouse:stripe"
  ats: Ats
  token: string
  name: string
  archetype: string | null
}

export interface RawJob {
  sourceId: string
  title: string
  location: string
  url: string
  postedAt: string | null
  description: string
  department: string
  compensation: string
  workplace: 'remote' | 'hybrid' | 'onsite' | null
  /** Platform-specific pointer used to fetch the full posting (Workday: the posting's path). */
  ref?: string
  /** The company's logo, when the feed sends one. */
  logo?: string
}

/** Only a plain https image link is kept; anything else is dropped. */
export const safeLogo = (v: unknown): string | undefined => {
  const s = typeof v === 'string' ? v.trim() : ''
  return /^https:\/\/[^\s"'<>]+$/.test(s) && s.length < 500 ? s : undefined
}

export interface JobRow {
  id: string
  title: string
  company: string
  company_id: string | null // null for roles that come from a job-search API rather than a company board
  location: string
  country: 'US' | 'IN' | 'OTHER'
  market: 'india' | 'us' | 'remote_global'
  work_mode: 'remote' | 'hybrid' | 'onsite' | null
  level: 'apm' | 'pm' | 'senior' | 'lead'
  track: string
  archetype: string | null
  skills: string[]
  years_required: number | null
  logo_url: string | null
  salary_min: number | null
  salary_max: number | null
  salary_currency: 'INR' | 'USD' | null
  department: string | null
  description: string
  url: string
  posted_on: string
  posted_at: string
  source: Source
  is_active: true
  last_seen_at: string
}

const wd = (token: string) => { const [tenant, dc, site] = token.split('/'); return { tenant, dc, site, base: `https://${tenant}.${dc}.myworkdayjobs.com` } }

export const boardUrl = (c: BoardCo): string => {
  const t = encodeURIComponent(c.token)
  switch (c.ats) {
    case 'greenhouse': return `https://boards-api.greenhouse.io/v1/boards/${t}/jobs` // the list is small; full text is fetched per kept role
    case 'lever': return `https://api.lever.co/v0/postings/${t}?mode=json`
    case 'ashby': return `https://api.ashbyhq.com/posting-api/job-board/${t}?includeCompensation=true`
    case 'workable': return `https://apply.workable.com/api/v1/widget/accounts/${t}?details=true`
    case 'recruitee': return `https://${t}.recruitee.com/api/offers/`
    case 'smartrecruiters': return `https://api.smartrecruiters.com/v1/companies/${t}/postings?limit=100&q=product%20manager`
    case 'workday': { const w = wd(c.token); return `${w.base}/wday/cxs/${w.tenant}/${w.site}/jobs` } // a POST; see fetchBoard
    case 'careers': return c.token // the company's own careers page or sitemap; see crawlCareers
  }
}

/** Reads a whole board (all pages) through the caller's `getJson`, which GETs or POSTs and returns parsed JSON or throws. */
export async function fetchBoard(c: BoardCo, getJson: (url: string, init?: { method: string; body: string; headers: Record<string, string> }) => Promise<any>, io?: CareersIo): Promise<unknown> { // eslint-disable-line @typescript-eslint/no-explicit-any
  if (c.ats === 'careers') { if (!io) throw new Error('careers pages need a page reader'); return crawlCareers(c, io) }
  if (c.ats === 'workday') {
    // Workday has no date sort and "Product Manager" matches loosely, so read the best-ranked 100 and filter by title and date.
    const all: any[] = [] // eslint-disable-line @typescript-eslint/no-explicit-any
    for (let offset = 0; offset < 100; offset += 20) {
      const j = await getJson(boardUrl(c), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ appliedFacets: {}, limit: 20, offset, searchText: 'product manager' }) })
      all.push(...(j?.jobPostings ?? []))
      if (offset + 20 >= (j?.total ?? 0)) break
    }
    return { jobPostings: all }
  }
  if (c.ats === 'smartrecruiters') {
    const all: any[] = [] // eslint-disable-line @typescript-eslint/no-explicit-any
    for (let offset = 0; offset < 300; offset += 100) {
      const j = await getJson(`${boardUrl(c)}&offset=${offset}`)
      all.push(...(j?.content ?? []))
      if (offset + 100 >= (j?.totalFound ?? 0)) break
    }
    return { content: all }
  }
  return getJson(boardUrl(c))
}

/** Greenhouse sends the description only on a per-job request when you ask for the list without `content`. */
export const greenhouseDetailUrl = (token: string, id: string): string => `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(token)}/jobs/${encodeURIComponent(id)}`

/** Cheap pre-filter run before any text conversion: only fresh product-manager titles are worth the work. */
export const keepFor = (now: Date, windowHours = FEED_WINDOW_HOURS) => (title: string, postedAt: string | null): boolean => {
  if (!postedAt) return false
  const age = (now.getTime() - new Date(postedAt).getTime()) / 3_600_000
  return age <= windowHours && age >= -24 && isProductManagerTitle(title)
}
export type Keep = (title: string, postedAt: string | null) => boolean

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', rsquo: '’', lsquo: '‘', ldquo: '“', rdquo: '”', ndash: '–', mdash: '—', hellip: '…', bull: '•' }
const decode = (s: string) =>
  s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === '#') {
      const code = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)
      return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : m
    }
    return ENTITIES[e.toLowerCase()] ?? m
  })

/** HTML (possibly entity-escaped, as Greenhouse sends it) to readable plain text, capped so rows stay small. */
export function htmlToText(html: string, max = 6000): string {
  let t = html || ''
  if (/&lt;\w+/.test(t) && !/<\w+/.test(t)) t = decode(t) // Greenhouse: the markup itself is escaped
  t = t
    .replace(/<\s*(script|style)[^>]*>[\s\S]*?<\/\s*\1\s*>/gi, ' ')
    .replace(/<\s*li[^>]*>/gi, '\n• ')
    .replace(/<\s*\/\s*(p|div|h[1-6]|ul|ol|tr)\s*>|<\s*br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
  return decode(t).replace(/[ \t ]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/(^|\n)• ?\n+/g, '$1• ').replace(/\n{3,}/g, '\n\n').trim().slice(0, max)
}

const iso = (v: unknown): string | null => {
  if (v == null || v === '') return null
  const d = typeof v === 'number' ? new Date(v) : new Date(String(v))
  return Number.isNaN(d.getTime()) ? null : d.toISOString()
}

type J = Record<string, any> // eslint-disable-line @typescript-eslint/no-explicit-any

export function normalizeGreenhouse(json: J, keep?: Keep): RawJob[] {
  return (json?.jobs ?? []).filter((j: J) => !keep || keep(String(j.title ?? ''), iso(j.first_published) ?? iso(j.updated_at))).map((j: J) => ({
    sourceId: String(j.id),
    title: String(j.title ?? ''),
    location: String(j.location?.name ?? ''),
    url: String(j.absolute_url ?? ''),
    postedAt: iso(j.first_published) ?? iso(j.updated_at),
    description: j.content ? htmlToText(String(j.content)) : '',
    department: String(j.departments?.[0]?.name ?? ''),
    compensation: '',
    workplace: null,
  }))
}

export function normalizeLever(json: J, keep?: Keep): RawJob[] {
  const wp = (v: unknown) => (v === 'remote' || v === 'hybrid' || v === 'onsite' ? v : null)
  return (Array.isArray(json) ? json : []).filter((j: J) => !keep || keep(String(j.text ?? ''), iso(j.createdAt))).map((j: J) => {
    const lists = (j.lists ?? []).map((l: J) => `${l.text ?? ''}\n${htmlToText(String(l.content ?? ''))}`).join('\n')
    const locs: string[] = j.categories?.allLocations?.length ? j.categories.allLocations : [j.categories?.location ?? '']
    return {
      sourceId: String(j.id),
      title: String(j.text ?? ''),
      location: locs.filter(Boolean).join('; '),
      url: String(j.hostedUrl ?? j.applyUrl ?? ''),
      postedAt: iso(j.createdAt),
      description: [j.descriptionPlain, lists, j.additionalPlain].filter(Boolean).join('\n\n').slice(0, 6000),
      department: String(j.categories?.department ?? ''),
      compensation: j.salaryRange ? `${j.salaryRange.currency ?? ''} ${j.salaryRange.min ?? ''} - ${j.salaryRange.max ?? ''}` : '',
      workplace: wp(j.workplaceType),
    }
  })
}

export function normalizeAshby(json: J, keep?: Keep): RawJob[] {
  return (json?.jobs ?? [])
    .filter((j: J) => j.isListed !== false && (!keep || keep(String(j.title ?? ''), iso(j.publishedAt))))
    .map((j: J) => {
      const locs = [j.location, ...(j.secondaryLocations ?? []).map((l: J) => l.location)].filter(Boolean)
      const w = String(j.workplaceType ?? '').toLowerCase()
      return {
        sourceId: String(j.id),
        title: String(j.title ?? ''),
        location: locs.join('; ') || (j.isRemote ? 'Remote' : ''),
        url: String(j.jobUrl ?? j.applyUrl ?? ''),
        postedAt: iso(j.publishedAt),
        description: String(j.descriptionPlain ?? htmlToText(String(j.descriptionHtml ?? ''))).slice(0, 6000),
        department: String(j.department ?? j.team ?? ''),
        compensation: String(j.compensation?.compensationTierSummary ?? j.compensation?.scrapeableCompensationSalarySummary ?? ''),
        workplace: w === 'remote' ? 'remote' : w === 'hybrid' ? 'hybrid' : w === 'onsite' ? 'onsite' : j.isRemote ? 'remote' : null,
      }
    })
}

/** Dates without a time ("2026-11-29") count as "now" when they are today, so a role posted today is never judged older than it is. */
const dateOnly = (v: unknown, now: Date): string | null => {
  if (!v) return null
  const x = String(v)
  if (/^\d{4}-\d{2}-\d{2}$/.test(x)) return x === now.toISOString().slice(0, 10) ? now.toISOString() : `${x}T23:59:59.000Z`
  return iso(x.replace(' UTC', 'Z').replace(/^(\d{4}-\d{2}-\d{2}) (\d)/, '$1T$2'))
}

/** Workday only says "Posted Today", "Posted 4 Days Ago" or "Posted 30+ Days Ago". */
export function workdayPostedAt(text: string, now: Date): string | null {
  const t = String(text ?? '').toLowerCase()
  if (t.includes('today')) return now.toISOString()
  if (t.includes('yesterday')) return new Date(now.getTime() - 86_400_000).toISOString()
  const n = t.match(/(\d+)\+?\s*days?/)
  return n ? new Date(now.getTime() - Number(n[1]) * 86_400_000).toISOString() : null
}

export function normalizeWorkable(json: J, keep?: Keep, now = new Date()): RawJob[] {
  return (json?.jobs ?? []).filter((j: J) => !keep || keep(String(j.title ?? ''), dateOnly(j.published_on ?? j.created_at, now))).map((j: J) => ({
    sourceId: String(j.shortcode),
    title: String(j.title ?? ''),
    location: [j.city, j.state, j.country].filter(Boolean).join(', '),
    url: String(j.url ?? j.shortlink ?? ''),
    postedAt: dateOnly(j.published_on ?? j.created_at, now),
    description: htmlToText(String(j.description ?? '')),
    department: String(j.department ?? ''),
    compensation: '',
    workplace: String(j.telecommuting) === 'true' ? 'remote' : null,
  }))
}

export function normalizeRecruitee(json: J, keep?: Keep, now = new Date()): RawJob[] {
  return (json?.offers ?? []).filter((j: J) => j.status === 'published' && (!keep || keep(String(j.title ?? ''), dateOnly(j.published_at ?? j.created_at, now)))).map((j: J) => ({
    sourceId: String(j.id),
    title: String(j.title ?? ''),
    location: String(j.location ?? ''),
    url: String(j.careers_url ?? ''),
    postedAt: dateOnly(j.published_at ?? j.created_at, now),
    description: htmlToText(`${j.description ?? ''}\n${j.requirements ?? ''}`),
    department: String(j.department ?? ''),
    compensation: '',
    workplace: j.remote === true ? 'remote' : null,
  }))
}

export function normalizeSmartRecruiters(json: J, keep?: Keep, token = ''): RawJob[] {
  return (json?.content ?? []).filter((j: J) => !keep || keep(String(j.name ?? ''), iso(j.releasedDate))).map((j: J) => ({
    sourceId: String(j.id),
    title: String(j.name ?? ''),
    location: String(j.location?.fullLocation ?? [j.location?.city, j.location?.country].filter(Boolean).join(', ')),
    url: `https://jobs.smartrecruiters.com/${token}/${j.id}`,
    postedAt: iso(j.releasedDate),
    description: '', // filled in by enrich()
    department: String(j.department?.label ?? j.function?.label ?? ''),
    compensation: '',
    workplace: j.location?.remote === true ? 'remote' : j.location?.hybrid === true ? 'hybrid' : null,
  }))
}

export function normalizeWorkday(json: J, keep?: Keep, token = '', now = new Date()): RawJob[] {
  const w = wd(token)
  return (json?.jobPostings ?? []).filter((j: J) => !keep || keep(String(j.title ?? ''), workdayPostedAt(j.postedOn, now))).map((j: J) => ({
    sourceId: String(j.externalPath ?? '').split('/').pop() ?? '',
    title: String(j.title ?? ''),
    location: String(j.locationsText ?? ''), // "2 Locations": enrich() replaces it with the real places
    url: `${w.base}/${w.site}${j.externalPath ?? ''}`,
    postedAt: workdayPostedAt(j.postedOn, now),
    description: '',
    department: '',
    compensation: '',
    workplace: null,
    ref: String(j.externalPath ?? ''),
  }))
}

/** Platforms whose list does not carry the full posting, so each kept role is fetched once more. */
export const needsDetail = (ats: Ats): boolean => ats === 'greenhouse' || ats === 'smartrecruiters' || ats === 'workday'

export async function enrich(c: BoardCo, r: RawJob, getJson: (url: string) => Promise<any>): Promise<void> { // eslint-disable-line @typescript-eslint/no-explicit-any
  if (c.ats === 'greenhouse') {
    r.description = htmlToText(String((await getJson(greenhouseDetailUrl(c.token, r.sourceId))).content ?? ''))
  } else if (c.ats === 'smartrecruiters') {
    const d = await getJson(`https://api.smartrecruiters.com/v1/companies/${encodeURIComponent(c.token)}/postings/${encodeURIComponent(r.sourceId)}`)
    const sec = d?.jobAd?.sections ?? {}
    r.description = htmlToText(['jobDescription', 'qualifications', 'additionalInformation'].map((k) => String(sec[k]?.text ?? '')).join('\n'))
    if (d?.postingUrl) r.url = String(d.postingUrl)
  } else if (c.ats === 'workday') {
    const w = wd(c.token)
    const d = (await getJson(`${w.base}/wday/cxs/${w.tenant}/${w.site}${r.ref}`))?.jobPostingInfo ?? {}
    r.description = htmlToText(String(d.jobDescription ?? ''))
    r.location = [d.location, ...(d.additionalLocations ?? []), d.country?.descriptor].filter(Boolean).join('; ') || r.location
    if (d.externalUrl) r.url = String(d.externalUrl)
  }
}

/**
 * Adzuna is a licensed job-search API (not a company board): one search per country for product-manager roles.
 * Needs a free app id and key (ADZUNA_APP_ID, ADZUNA_APP_KEY). Its text is a short snippet, and every role must link back through `redirect_url`.
 */
/** India only, one call: the free trial allows 25 calls a month. */
export const ADZUNA_COUNTRIES = ['in'] as const
export const adzunaUrl = (country: string, page: number, id: string, key: string, maxDaysOld = 2): string =>
  `https://api.adzuna.com/v1/api/jobs/${country}/search/${page}?app_id=${encodeURIComponent(id)}&app_key=${encodeURIComponent(key)}&results_per_page=50&title_only=${encodeURIComponent('product manager')}&max_days_old=${maxDaysOld}&sort_by=date&content-type=application/json`

/** Whether Adzuna may be called now: a weekday in India, nothing in the last 20 hours, and under the monthly budget (22 of the 25 free calls). */
export function adzunaAllowed(now: Date, callsThisMonth: number, hoursSinceLastCall: number | null): { ok: boolean; why?: string; monday: boolean } {
  const ist = new Date(now.getTime() + 5.5 * 3_600_000)
  const dow = ist.getUTCDay()
  if (dow === 0 || dow === 6) return { ok: false, why: 'weekend', monday: false }
  if (callsThisMonth >= 22) return { ok: false, why: 'monthly budget used', monday: dow === 1 }
  if (hoursSinceLastCall !== null && hoursSinceLastCall < 20) return { ok: false, why: 'already called today', monday: dow === 1 }
  return { ok: true, monday: dow === 1 } // Monday also has to cover the weekend
}

export function normalizeAdzuna(json: J, keep?: Keep, country = 'in'): (RawJob & { company: string })[] {
  return (json?.results ?? []).filter((j: J) => !keep || keep(String(j.title ?? ''), iso(j.created))).map((j: J) => ({
    sourceId: `${country}-${String(j.id)}`,
    title: String(j.title ?? '').replace(/<\/?[^>]+>/g, ''),
    company: String(j.company?.display_name ?? ''),
    location: String(j.location?.display_name ?? ''),
    url: String(j.redirect_url ?? ''),
    postedAt: iso(j.created),
    description: htmlToText(String(j.description ?? '')),
    department: '',
    compensation: j.salary_min && j.salary_max ? `${country === 'in' ? 'INR' : 'USD'} ${Math.round(j.salary_min)} - ${Math.round(j.salary_max)}` : '',
    workplace: null,
  })).filter((r: { company: string }) => r.company)
}

/**
 * Himalayas: a free, keyless feed of remote jobs from companies worldwide, with full descriptions and the countries each role is open to.
 * We search it for product-manager roles, newest first. Roles link to their Himalayas page and are labelled "via Himalayas".
 */
export const himalayasUrl = (page: number): string => `https://himalayas.app/jobs/api/search?q=${encodeURIComponent('product manager')}&sort=recent&page=${page}`

/** A remote role is only useful here when it is open to India, the US or anywhere. "Remote, Philippines" or "Canada Only" is not. */
export const openToUsIndiaOrWorld = (text: string): boolean => {
  const t = text.toLowerCase().replace(/^remote,?\s*/, '').trim()
  return t === '' || /\b(worldwide|anywhere|global|international)\b/.test(t) || /\b(us|usa|u\.s\.|united states|america|india)\b/.test(t)
}

export function normalizeHimalayas(json: J, keep?: Keep): (RawJob & { company: string })[] {
  const epoch = (v: unknown) => (v ? new Date(Number(v) * 1000).toISOString() : null)
  const money = (j: J) => (j.minSalary && j.maxSalary && j.salaryPeriod === 'annual' ? `${j.currency ?? 'USD'} ${Math.round(Number(j.minSalary))} - ${Math.round(Number(j.maxSalary))}` : '')
  return (json?.jobs ?? []).filter((j: J) => !keep || keep(String(j.title ?? ''), epoch(j.pubDate))).map((j: J) => {
    const all: string[] = Array.isArray(j.locationRestrictions) ? j.locationRestrictions : []
    const places = all.filter((p) => /^(india|united states)$/i.test(String(p).trim()))
    if (all.length && !places.length) return null // open only to other countries
    return {
      sourceId: String(j.guid ?? j.applicationLink ?? '').split('/').slice(-3).join('-'),
      title: String(j.title ?? ''),
      company: String(j.companyName ?? ''),
      location: places.length ? `Remote, ${places.join(', ')}` : 'Remote, Worldwide',
      url: String(j.applicationLink ?? j.guid ?? ''),
      postedAt: epoch(j.pubDate),
      description: htmlToText(String(j.description ?? j.excerpt ?? '')),
      department: '',
      compensation: money(j),
      workplace: 'remote' as const,
      logo: safeLogo(j.companyLogo),
    }
  }).filter((r: { company: string; url: string } | null) => r && r.company && r.url)
}

/**
 * Remote OK: a free, keyless feed of remote tech jobs. Its terms ask for a followed link back and a mention as the source:
 * Apply goes to Remote OK's page and the role is labelled "via Remote OK". The first array element is a legal notice.
 */
export const REMOTEOK_URL = 'https://remoteok.com/api?tag=product'

export function normalizeRemoteOk(json: J, keep?: Keep): (RawJob & { company: string })[] {
  return (Array.isArray(json) ? json.slice(1) : []).filter((j: J) => openToUsIndiaOrWorld(String(j.location ?? '')) && (!keep || keep(String(j.position ?? ''), iso(j.date)))).map((j: J) => ({
    sourceId: String(j.id ?? j.slug ?? ''),
    title: String(j.position ?? ''),
    company: String(j.company ?? ''),
    location: `Remote${j.location ? `, ${j.location}` : ''}`,
    url: String(j.apply_url ?? j.url ?? ''),
    postedAt: iso(j.date),
    description: htmlToText(String(j.description ?? '')),
    department: '',
    compensation: Number(j.salary_min) > 0 && Number(j.salary_max) > 0 ? `USD ${Math.round(Number(j.salary_min))} - ${Math.round(Number(j.salary_max))}` : '',
    workplace: 'remote' as const,
    logo: safeLogo(j.company_logo) ?? safeLogo(j.logo),
  })).filter((r: { company: string; url: string }) => r.company && r.url)
}

/* ------------------------------------------------------------------ company careers pages (schema.org JobPosting) */
// Many companies publish each opening with schema.org "JobPosting" data in the page, the same markup Google for Jobs reads. For a company
// that is not on a job-board platform we read its own careers page (or sitemap), follow the links that look like product roles, and read that
// data. We never read a page its robots.txt disallows for crawlers, and we identify ourselves.

export interface CareersIo {
  /** The page text, or throws. */
  getText: (url: string) => Promise<string>
  /** False when the site's robots.txt disallows the address for us. */
  allowed: (url: string) => Promise<boolean>
}

/** Small robots.txt reader: the rules for our name, else for everyone; longest matching rule wins, and Allow beats Disallow on a tie. */
export function robotsAllows(robots: string, path: string, agent = 'productrezbot'): boolean {
  const groups: { agents: string[]; rules: { allow: boolean; path: string }[] }[] = []
  let cur: (typeof groups)[number] | null = null
  let lastWasAgent = false
  for (const raw of robots.split(/\r?\n/)) {
    const line = raw.replace(/#.*/, '').trim()
    const m = line.match(/^([a-z-]+)\s*:\s*(.*)$/i)
    if (!m) continue
    const k = m[1].toLowerCase(), v = m[2].trim()
    if (k === 'user-agent') { if (!cur || !lastWasAgent) { cur = { agents: [], rules: [] }; groups.push(cur) } cur.agents.push(v.toLowerCase()); lastWasAgent = true; continue }
    lastWasAgent = false
    if (cur && (k === 'allow' || k === 'disallow')) cur.rules.push({ allow: k === 'allow', path: v })
  }
  const mine = groups.filter((g) => g.agents.some((a) => a !== '*' && agent.includes(a)))
  const rules = (mine.length ? mine : groups.filter((g) => g.agents.includes('*'))).flatMap((g) => g.rules).filter((r) => r.path !== '')
  let best: { allow: boolean; len: number } | null = null
  for (const r of rules) {
    const re = new RegExp('^' + r.path.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\\\$$/, '$'))
    if (re.test(path) && (!best || r.path.length > best.len || (r.path.length === best.len && r.allow))) best = { allow: r.allow, len: r.path.length }
  }
  return best ? best.allow : true
}

/** Every schema.org JobPosting found in a page's JSON-LD, including ones nested in @graph and ItemList. */
export function jsonLdPostings(html: string): J[] {
  const out: J[] = []
  const walk = (n: any) => { // eslint-disable-line @typescript-eslint/no-explicit-any
    if (!n || typeof n !== 'object') return
    if (Array.isArray(n)) return n.forEach(walk)
    const t = ([] as string[]).concat(n['@type'] ?? []).map((x) => String(x).toLowerCase())
    if (t.includes('jobposting')) out.push(n)
    for (const k of ['@graph', 'itemListElement', 'item', 'mainEntity']) if (n[k]) walk(n[k])
  }
  for (const m of html.matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    try { walk(JSON.parse(m[1].trim())) } catch { /* a page with broken JSON-LD just has no postings */ }
  }
  return out
}

const hash = (s: string) => { let h = 5381; for (const c of s) h = ((h << 5) + h + c.charCodeAt(0)) >>> 0; return h.toString(36) }
const JOB_LINK = /(job|career|opening|position|vacanc|requisition|role)/i
const PRODUCT_LINK = /product[-_ %20]*(manager|management|lead|owner|head|director|vp)|\bpm\b|head[-_ ]of[-_ ]product|group[-_ ]product|director[-_ ]product|vp[-_ ]product/i

/** Addresses on a careers page (or sitemap) that look like product-role postings on the same site. */
export function careerLinks(html: string, base: string): string[] {
  const host = new URL(base).hostname.replace(/^www\./, '')
  const root = host.split('.').slice(-2).join('.')
  const urls = new Set<string>()
  const add = (href: string, text = '') => {
    try {
      const u = new URL(href.replace(/&amp;/g, '&'), base)
      if (!/^https?:$/.test(u.protocol) || !u.hostname.endsWith(root)) return
      u.hash = ''
      if (JOB_LINK.test(u.pathname + u.search) && (PRODUCT_LINK.test(decodeURIComponent(u.pathname + u.search)) || PRODUCT_LINK.test(text))) urls.add(u.toString())
    } catch { /* not a link */ }
  }
  if (/<(urlset|sitemapindex)\b/i.test(html)) for (const m of html.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/gi)) add(m[1])
  else for (const m of html.matchAll(/<a\b[^>]*?href=["']([^"'#][^"']*)["'][^>]*>([\s\S]*?)<\/a>/gi)) add(m[1], m[2].replace(/<[^>]+>/g, ' '))
  return [...urls]
}

/** Reads a careers page or sitemap and returns the JobPosting records of its product roles. */
export async function crawlCareers(c: BoardCo, io: CareersIo, maxPages = 40): Promise<{ jobs: J[] }> {
  const jobs: J[] = []
  const seen = new Set<string>()
  const take = (list: J[], url: string) => { for (const j of list) { const u = String(j.url ?? j.sameAs ?? url); if (!seen.has(u)) { seen.add(u); jobs.push({ ...j, _url: u }) } } }
  if (!(await io.allowed(c.token))) throw new Error('robots.txt disallows this page')
  let html = await io.getText(c.token)
  // A sitemap index points at more sitemaps: follow the ones that look like jobs.
  if (/<sitemapindex\b/i.test(html)) {
    const kids = [...html.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/gi)].map((m) => m[1]).filter((u) => JOB_LINK.test(u)).slice(0, 4)
    html = (await Promise.all(kids.map((k) => io.getText(k).catch(() => '')))).join('\n')
  }
  take(jsonLdPostings(html), c.token) // the listing page itself may carry the postings
  const links = careerLinks(html, c.token).filter((u) => !seen.has(u)).slice(0, maxPages)
  for (let i = 0; i < links.length; i += 5) {
    await Promise.all(links.slice(i, i + 5).map(async (u) => {
      try {
        if (!(await io.allowed(u))) return
        take(jsonLdPostings(await io.getText(u)), u)
      } catch { /* one page failing does not lose the rest */ }
    }))
  }
  return { jobs }
}

export function normalizeCareers(json: J, keep?: Keep, now = new Date(), company = ''): RawJob[] {
  const place = (l: J): string => {
    const a = l?.address ?? l
    return [a?.addressLocality, a?.addressRegion, typeof a?.addressCountry === 'object' ? a.addressCountry?.name : a?.addressCountry].filter(Boolean).join(', ')
  }
  const out: RawJob[] = []
  for (const j of json?.jobs ?? []) {
    const title = String(j.title ?? j.name ?? '').trim()
    const url = String(j._url ?? j.url ?? '')
    const posted = dateOnly(j.datePosted, now)
    if (!title || !url || !posted) continue
    if (j.validThrough && new Date(j.validThrough).getTime() < now.getTime() - 86_400_000) continue // already closed
    if (keep && !keep(title, posted)) continue
    const remote = String(j.jobLocationType ?? '').toUpperCase() === 'TELECOMMUTE'
    const locs = ([] as J[]).concat(j.jobLocation ?? []).map(place).filter(Boolean)
    const req = ([] as J[]).concat(j.applicantLocationRequirements ?? []).map((r) => String(r?.name ?? '')).filter(Boolean)
    const sal = j.baseSalary?.value ?? {}
    const per = String(sal.unitText ?? '').toUpperCase()
    out.push({
      sourceId: hash(url),
      title,
      location: [...locs, ...(remote ? req.map((r) => `Remote, ${r}`) : [])].join('; ') || (remote ? 'Remote' : ''),
      url,
      postedAt: posted,
      description: htmlToText(String(j.description ?? '')),
      department: String(j.industry ?? j.occupationalCategory ?? ''),
      compensation: sal.minValue && sal.maxValue && per === 'YEAR' ? `${j.baseSalary?.currency ?? ''} ${sal.minValue} - ${sal.maxValue}` : '',
      workplace: remote ? 'remote' : null,
      company: String(j.hiringOrganization?.name ?? company),
    } as RawJob)
  }
  return out
}

/** Ids of every posting currently open on a board, whatever its age. Used to tell which stored roles are still live. */
export function boardIds(ats: Ats, json: unknown, token: string): string[] {
  const j = json as J
  const ids: string[] =
    ats === 'lever' ? (Array.isArray(j) ? j : []).map((x: J) => String(x.id))
    : ats === 'ashby' ? (j?.jobs ?? []).filter((x: J) => x.isListed !== false).map((x: J) => String(x.id))
    : ats === 'workable' ? (j?.jobs ?? []).map((x: J) => String(x.shortcode))
    : ats === 'recruitee' ? (j?.offers ?? []).filter((x: J) => x.status === 'published').map((x: J) => String(x.id))
    : ats === 'smartrecruiters' ? (j?.content ?? []).map((x: J) => String(x.id))
    : ats === 'workday' ? (j?.jobPostings ?? []).map((x: J) => String(x.externalPath ?? '').split('/').pop() ?? '')
    : ats === 'careers' ? (j?.jobs ?? []).map((x: J) => hash(String(x._url ?? x.url ?? '')))
    : (j?.jobs ?? []).map((x: J) => String(x.id))
  return ids.filter(Boolean).map((id) => `${ats}:${token}:${id}`)
}

export const normalize = (ats: Ats, json: unknown, keep?: Keep, token = '', now = new Date()): RawJob[] => {
  const x = json as J
  switch (ats) {
    case 'greenhouse': return normalizeGreenhouse(x, keep)
    case 'lever': return normalizeLever(x, keep)
    case 'ashby': return normalizeAshby(x, keep)
    case 'workable': return normalizeWorkable(x, keep, now)
    case 'recruitee': return normalizeRecruitee(x, keep, now)
    case 'smartrecruiters': return normalizeSmartRecruiters(x, keep, token)
    case 'workday': return normalizeWorkday(x, keep, token, now)
    case 'careers': return normalizeCareers(x, keep, now)
  }
}

/**
 * Classifies a posting and returns the row to store, or null when it should be skipped:
 * not a product-manager role, outside the US, India and remote-global markets, or older than the freshness window.
 */
/** A company board, or the stand-in used for roles that come from Adzuna's search API. */
export type RowCompany = Omit<Company, 'ats'> & { ats: Source }
export function toRow(raw: RawJob, company: RowCompany, now: Date, windowHours = FEED_WINDOW_HOURS): JobRow | null {
  if (!raw.title || !raw.url || !raw.postedAt) return null
  const posted = new Date(raw.postedAt)
  const ageH = (now.getTime() - posted.getTime()) / 3_600_000
  if (ageH > windowHours || ageH < -24) return null
  const c = classifyJob({ title: raw.title, location: raw.location, description: raw.description, department: raw.department, compensation: raw.compensation })
  if (!c.isPm || c.market === 'other') return null
  return {
    id: `${company.ats}:${company.token}:${raw.sourceId}`,
    title: raw.title.slice(0, 200),
    company: company.name,
    company_id: (PLATFORMS as string[]).includes(company.ats) ? company.id : null,
    location: raw.location.slice(0, 200),
    country: c.country,
    market: c.market,
    work_mode: raw.workplace ?? c.workMode,
    level: c.level,
    track: c.track,
    archetype: company.archetype,
    skills: c.skills,
    years_required: c.yearsRequired,
    logo_url: raw.logo ?? null,
    salary_min: c.salary?.min ?? null,
    salary_max: c.salary?.max ?? null,
    salary_currency: c.salary?.currency ?? null,
    department: raw.department || null,
    description: raw.description,
    url: raw.url,
    posted_on: posted.toISOString().slice(0, 10),
    posted_at: posted.toISOString(),
    source: company.ats,
    is_active: true,
    last_seen_at: now.toISOString(),
  }
}
