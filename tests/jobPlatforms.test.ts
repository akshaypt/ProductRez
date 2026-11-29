import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { boardIds, boardUrl, enrich, fetchBoard, needsDetail, normalize, toRow, workdayPostedAt, type Company } from '../supabase/functions/_shared/jobs/sources.ts'

const fx = (n: string) => JSON.parse(readFileSync(`tests/fixtures/jobs/${n}.json`, 'utf8'))
const NOW = new Date('2026-11-29T08:00:00Z')
const co = (ats: Company['ats'], token: string, name: string): Company => ({ id: `${ats}:${token}`, ats, token, name, archetype: 'scaleup' })
const all = () => true

describe('board addresses', () => {
  it('points at each platform’s public API', () => {
    expect(boardUrl({ ats: 'workable', token: 'huggingface' })).toBe('https://apply.workable.com/api/v1/widget/accounts/huggingface?details=true')
    expect(boardUrl({ ats: 'recruitee', token: 'bunq' })).toBe('https://bunq.recruitee.com/api/offers/')
    expect(boardUrl({ ats: 'smartrecruiters', token: 'BoschGroup' })).toContain('/companies/BoschGroup/postings')
    expect(boardUrl({ ats: 'workday', token: 'wf/wd1/WellsFargoJobs' })).toBe('https://wf.wd1.myworkdayjobs.com/wday/cxs/wf/WellsFargoJobs/jobs')
  })
})

describe('Workable', () => {
  it('reads the list, with the description in it, and treats a date posted today as now', () => {
    const raw = normalize('workable', fx('workable'), all, 'huggingface', NOW)
    expect(raw).toHaveLength(3)
    expect(raw[0].postedAt).toBe(NOW.toISOString()) // published_on is today
    expect(raw[1].postedAt).toMatch(/T23:59:59/) // an earlier date counts as the end of that day
    expect(raw[0].location).toContain('France')
    expect(raw[0].description.length).toBeGreaterThan(50)
    expect(raw[0].workplace).toBe('remote')
    expect(needsDetail('workable')).toBe(false)
  })
  it('lists the open ids', () => expect(boardIds('workable', fx('workable'), 'hf')[0]).toMatch(/^workable:hf:/))
})

describe('Recruitee', () => {
  it('reads published offers with UTC timestamps', () => {
    const raw = normalize('recruitee', fx('recruitee'), all, 'bunq', NOW)
    expect(raw.length).toBeGreaterThan(0)
    expect(raw[0].postedAt).toMatch(/^2026-11-/)
    expect(raw[0].url).toContain('careers.bunq.com')
    expect(boardIds('recruitee', fx('recruitee'), 'bunq')[0]).toMatch(/^recruitee:bunq:\d+/)
  })
})

describe('SmartRecruiters', () => {
  it('reads the list with an exact release time, and fills the text from the posting', async () => {
    const raw = normalize('smartrecruiters', fx('smartrecruiters'), all, 'BoschGroup')
    expect(raw[0]).toMatchObject({ sourceId: expect.any(String), url: expect.stringContaining('jobs.smartrecruiters.com/BoschGroup/') })
    expect(raw[0].postedAt).toMatch(/^2026-11-29T/)
    expect(raw[0].location).toMatch(/india/i)
    expect(needsDetail('smartrecruiters')).toBe(true)
    await enrich(co('smartrecruiters', 'BoschGroup', 'Bosch'), raw[0], async () => fx('smartrecruiters_detail'))
    expect(raw[0].description.length).toBeGreaterThan(100)
    expect(raw[0].url).toContain('jobs.smartrecruiters.com')
  })
})

describe('Workday', () => {
  it('turns "Posted N Days Ago" into a date', () => {
    expect(workdayPostedAt('Posted Today', NOW)).toBe(NOW.toISOString())
    expect(workdayPostedAt('Posted Yesterday', NOW)).toBe('2026-11-28T08:00:00.000Z')
    expect(workdayPostedAt('Posted 4 Days Ago', NOW)).toBe('2026-11-25T08:00:00.000Z')
    expect(workdayPostedAt('Posted 30+ Days Ago', NOW)).toBe('2026-10-30T08:00:00.000Z')
    expect(workdayPostedAt('', NOW)).toBeNull()
  })
  it('reads the list, then the real places and link from the posting', async () => {
    const raw = normalize('workday', fx('workday'), all, 'wf/wd1/WellsFargoJobs', NOW)
    expect(raw).toHaveLength(4)
    expect(raw[0].postedAt).toBe(NOW.toISOString())
    expect(raw[0].ref).toMatch(/^\/job\//)
    await enrich(co('workday', 'wf/wd1/WellsFargoJobs', 'Wells Fargo'), raw[0], async () => fx('workday_detail'))
    expect(raw[0].location).toContain('United States')
    expect(raw[0].description.length).toBeGreaterThan(100)
    expect(raw[0].url).toContain('WellsFargoJobs')
  })
  it('lists the open ids', () => expect(boardIds('workday', fx('workday'), 'wf/wd1/WellsFargoJobs')[0]).toMatch(/^workday:wf\/wd1\/WellsFargoJobs:/))
  it('reads up to five pages, a POST each', async () => {
    const calls: string[] = []
    const out = (await fetchBoard({ ats: 'workday', token: 'wf/wd1/S' }, async (_u, init) => { calls.push(String(init?.method)); return { total: 1000, jobPostings: [{ title: 'x' }] } })) as { jobPostings: unknown[] }
    expect(calls).toEqual(['POST', 'POST', 'POST', 'POST', 'POST'])
    expect(out.jobPostings).toHaveLength(5)
  })
})

describe('classification still applies to every platform', () => {
  it('stores a fresh PM role, whatever the platform', () => {
    const raw = { sourceId: '1', title: 'Senior Product Manager', location: 'Bengaluru, India', url: 'https://x', postedAt: NOW.toISOString(), description: 'Own the roadmap. SQL, experimentation.', department: '', compensation: '', workplace: null } as const
    for (const a of ['workable', 'smartrecruiters', 'recruitee', 'workday'] as const) {
      const row = toRow({ ...raw }, co(a, 'x', 'X'), NOW, 9)
      expect(row?.source, a).toBe(a)
      expect(row?.market, a).toBe('india')
    }
  })
})

describe('Adzuna (licensed search API)', () => {
  // Shaped after Adzuna's documented search response; not captured from the live API (that needs a key).
  const json = {
    results: [
      { id: '5001', title: 'Senior <strong>Product Manager</strong>', company: { display_name: 'Acme Pay' }, location: { display_name: 'Bengaluru, Karnataka' }, created: '2026-11-29T05:00:00Z', description: 'Own the roadmap for payments…', redirect_url: 'https://www.adzuna.in/land/ad/5001', salary_min: 3000000, salary_max: 4500000 },
      { id: '5002', title: 'Product Manager', company: { display_name: '' }, location: { display_name: 'Pune' }, created: '2026-11-29T05:00:00Z', description: 'x', redirect_url: 'https://x' },
    ],
  }
  it('keeps roles with a company, strips markup from the title and links back through Adzuna', async () => {
    const { normalizeAdzuna, adzunaUrl } = await import('../supabase/functions/_shared/jobs/sources.ts')
    const raw = normalizeAdzuna(json, all, 'in')
    expect(raw).toHaveLength(1)
    expect(raw[0]).toMatchObject({ sourceId: 'in-5001', title: 'Senior Product Manager', company: 'Acme Pay', url: 'https://www.adzuna.in/land/ad/5001' })
    expect(raw[0].compensation).toBe('INR 3000000 - 4500000')
    expect(adzunaUrl('in', 1, 'id', 'key')).toContain('/jobs/in/search/1?app_id=id&app_key=key')
  })
  it('reads a real India response (captured from the live API)', async () => {
    const { normalizeAdzuna } = await import('../supabase/functions/_shared/jobs/sources.ts')
    const raw = normalizeAdzuna(fx('adzuna'), all, 'in')
    expect(raw.length).toBeGreaterThan(0)
    expect(raw[0].url).toContain('adzuna.in')
    expect(raw[0].company).not.toBe('')
    expect(raw[0].postedAt).toMatch(/^2026-/)
  })
  it('is stored with no company board and its own source', () => {
    const r = { sourceId: 'in-5001', title: 'Senior Product Manager', location: 'Bengaluru, Karnataka', url: 'https://www.adzuna.in/land/ad/5001', postedAt: NOW.toISOString(), description: 'Own the roadmap. SQL.', department: '', compensation: '', workplace: null } as const
    const row = toRow({ ...r }, { id: 'adzuna', ats: 'adzuna', token: 'in', name: 'Acme Pay', archetype: null }, NOW, 9)
    expect(row).toMatchObject({ id: 'adzuna:in:in-5001', company: 'Acme Pay', company_id: null, source: 'adzuna', market: 'india' })
  })
})

describe('open job feeds (Himalayas, Remote OK)', () => {
  it('Himalayas: reads the countries a role is open to, the full text and the epoch time', async () => {
    const { normalizeHimalayas, himalayasUrl } = await import('../supabase/functions/_shared/jobs/sources.ts')
    const raw = normalizeHimalayas(fx('himalayas'), all)
    expect(raw.length).toBeGreaterThan(0)
    expect(raw[0].location).toMatch(/^Remote, /)
    expect(raw[0].workplace).toBe('remote')
    expect(raw[0].url).toContain('himalayas.app')
    expect(raw[0].description.length).toBeGreaterThan(50)
    expect(raw[0].postedAt).toMatch(/^2026-/)
    expect(himalayasUrl(2)).toContain('page=2')
  })
  it('Remote OK: skips the legal notice and links to Remote OK', async () => {
    const { normalizeRemoteOk } = await import('../supabase/functions/_shared/jobs/sources.ts')
    const raw = normalizeRemoteOk(fx('remoteok'), all)
    expect(raw.length).toBeGreaterThan(0)
    expect(raw[0].url.toLowerCase()).toContain('remoteok.com')
    expect(raw[0].company).not.toBe('')
  })
  it('a feed role is stored with the feed as its source and no company board', () => {
    const r = { sourceId: 'a-b-c', title: 'Product Manager', location: 'Remote, India', url: 'https://himalayas.app/x', postedAt: NOW.toISOString(), description: 'Own the roadmap. SQL.', department: '', compensation: '', workplace: 'remote' } as const
    const row = toRow({ ...r }, { id: 'himalayas', ats: 'himalayas', token: 'feed', name: 'Bjak', archetype: null }, NOW, 9)
    expect(row).toMatchObject({ id: 'himalayas:feed:a-b-c', company_id: null, source: 'himalayas', market: 'india', work_mode: 'remote' })
  })
})

describe('remote roles are kept only when open to India, the US or anywhere', () => {
  it('decides from the location text', async () => {
    const { openToUsIndiaOrWorld } = await import('../supabase/functions/_shared/jobs/sources.ts')
    for (const ok of ['', 'Remote', 'Worldwide', 'US Only', 'USA', 'United States', 'India', 'Remote, India', 'Anywhere']) expect(openToUsIndiaOrWorld(ok), ok).toBe(true)
    for (const no of ['Canada Only', 'UK Only', 'Europe', 'Remote, Philippines', 'Germany', 'LATAM']) expect(openToUsIndiaOrWorld(no), no).toBe(false)
  })
  it('Himalayas: a role open only to other countries is dropped; one open to India keeps just India and the US', async () => {
    const { normalizeHimalayas } = await import('../supabase/functions/_shared/jobs/sources.ts')
    const mk = (places: string[]) => ({ jobs: [{ title: 'Product Manager', companyName: 'X', guid: 'https://himalayas.app/companies/x/jobs/pm', applicationLink: 'https://himalayas.app/companies/x/jobs/pm', pubDate: '1795935665', locationRestrictions: places, description: '<p>hi</p>' }] })
    expect(normalizeHimalayas(mk(['Philippines', 'Taiwan']), all)).toHaveLength(0)
    expect(normalizeHimalayas(mk(['India', 'Philippines']), all)[0].location).toBe('Remote, India')
    expect(normalizeHimalayas(mk([]), all)[0].location).toBe('Remote, Worldwide')
  })
})

describe('company careers pages (schema.org JobPosting)', () => {
  const text = (n: string) => readFileSync(`tests/fixtures/jobs/${n}`, 'utf8')
  it('reads robots.txt: our own group wins, the longest rule wins, no file means allowed', async () => {
    const { robotsAllows } = await import('../supabase/functions/_shared/jobs/sources.ts')
    const txt = 'User-agent: *\nDisallow: /private\nDisallow: /careers/admin\nAllow: /careers/\n'
    expect(robotsAllows(txt, '/careers/jobs/x')).toBe(true)
    expect(robotsAllows(txt, '/private/a')).toBe(false)
    expect(robotsAllows(txt, '/careers/admin/x')).toBe(false) // longer Disallow beats Allow /careers/
    // a group written for our bot replaces the general one
    expect(robotsAllows(`${txt}\nUser-agent: ProductRezBot\nDisallow: /blocked\n`, '/private/a')).toBe(true)
    expect(robotsAllows(`${txt}\nUser-agent: ProductRezBot\nDisallow: /blocked\n`, '/blocked/x')).toBe(false)
    expect(robotsAllows('User-agent: *\nDisallow: /', '/anything')).toBe(false)
    expect(robotsAllows('User-agent: *\nDisallow: /\n\nUser-agent: ProductRezBot\nAllow: /', '/anything')).toBe(true)
    expect(robotsAllows('', '/x')).toBe(true)
  })
  it('finds JobPosting data inside @graph and ignores other JSON-LD', async () => {
    const { jsonLdPostings } = await import('../supabase/functions/_shared/jobs/sources.ts')
    const p = jsonLdPostings(text('careers_detail.html'))
    expect(p).toHaveLength(1)
    expect(p[0].title).toBe('Senior Product Manager, Payments')
    expect(jsonLdPostings('<script type="application/ld+json">{broken</script>')).toEqual([])
  })
  it('follows only product-role links on the same site, and reads a sitemap the same way', async () => {
    const { careerLinks } = await import('../supabase/functions/_shared/jobs/sources.ts')
    expect(careerLinks(text('careers_listing.html'), 'https://acme.com/careers').sort()).toEqual([
      'https://acme.com/careers/jobs/senior-product-manager-payments-1234',
      'https://careers.acme.com/openings/head-of-product-9',
    ])
    expect(careerLinks(text('careers_sitemap.xml'), 'https://acme.com/sitemap.xml')).toEqual(['https://acme.com/careers/jobs/senior-product-manager-payments-1234'])
  })
  it('crawls a listing, reads each detail page, turns them into roles, and never reads a disallowed page', async () => {
    const { crawlCareers, normalizeCareers } = await import('../supabase/functions/_shared/jobs/sources.ts')
    const read: string[] = []
    const io = {
      getText: async (u: string) => { read.push(u); return u.endsWith('/careers') ? text('careers_listing.html') : text('careers_detail.html') },
      allowed: async (u: string) => !u.includes('head-of-product'),
    }
    const json = await crawlCareers({ ats: 'careers', token: 'https://acme.com/careers' }, io)
    expect(read.some((u) => u.includes('head-of-product'))).toBe(false)
    const raw = normalizeCareers(json, all, NOW, 'Acme')
    expect(raw).toHaveLength(1)
    expect(raw[0]).toMatchObject({ title: 'Senior Product Manager, Payments', location: 'Bengaluru, Karnataka, IN', compensation: 'INR 3000000 - 4500000' })
    expect(raw[0].postedAt).toBe(NOW.toISOString()) // dated today
    expect(raw[0].description).toContain('SQL')
    const row = toRow(raw[0], co('careers', 'https://acme.com/careers', 'Acme Pay') as never, NOW, 9)
    expect(row).toMatchObject({ market: 'india', source: 'careers', company: 'Acme Pay' })
  })
  it('stops when the careers page itself is disallowed, and skips postings that are already closed', async () => {
    const { crawlCareers, normalizeCareers } = await import('../supabase/functions/_shared/jobs/sources.ts')
    await expect(crawlCareers({ ats: 'careers', token: 'https://acme.com/careers' }, { getText: async () => '', allowed: async () => false })).rejects.toThrow(/robots/)
    expect(normalizeCareers({ jobs: [{ title: 'Product Manager', datePosted: '2026-11-29', validThrough: '2026-10-01', _url: 'https://x/y' }] }, all, NOW)).toHaveLength(0)
  })
})

describe('Adzuna call budget (free trial: 25 calls a month)', () => {
  it('calls once a day, on weekdays in India, inside the monthly budget', async () => {
    const { adzunaAllowed } = await import('../supabase/functions/_shared/jobs/sources.ts')
    const tue = new Date('2026-12-01T03:30:00Z') // Tuesday 9:00 AM IST
    const mon = new Date('2026-11-30T03:30:00Z') // Monday 9:00 AM IST
    const sat = new Date('2026-11-28T03:30:00Z')
    const sun = new Date('2026-11-29T03:30:00Z')
    expect(adzunaAllowed(tue, 3, null)).toMatchObject({ ok: true, monday: false })
    expect(adzunaAllowed(mon, 3, 63)).toMatchObject({ ok: true, monday: true })
    expect(adzunaAllowed(sat, 0, null)).toMatchObject({ ok: false, why: 'weekend' })
    expect(adzunaAllowed(sun, 0, null)).toMatchObject({ ok: false, why: 'weekend' })
    expect(adzunaAllowed(tue, 3, 6)).toMatchObject({ ok: false, why: 'already called today' })
    expect(adzunaAllowed(tue, 22, 24)).toMatchObject({ ok: false, why: 'monthly budget used' })
    expect(adzunaAllowed(tue, 21, 24).ok).toBe(true)
  })
  it('a 9:00 AM IST run on a Sunday-evening UTC date is still judged by the India weekday', async () => {
    const { adzunaAllowed } = await import('../supabase/functions/_shared/jobs/sources.ts')
    expect(adzunaAllowed(new Date('2026-11-29T20:00:00Z'), 0, null).ok).toBe(true) // Monday 1:30 AM in India
  })
})
