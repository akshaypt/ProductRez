import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
// @ts-expect-error plain ESM module with no types
import { ARCHETYPES, ATS, candidateTokens, toSql, tokenGuesses, validate } from '../scripts/job-sources.mjs'
import { boardIds, boardUrl } from '../supabase/functions/_shared/jobs/sources'

const data = JSON.parse(readFileSync(new URL('../supabase/job-sources/companies.json', import.meta.url), 'utf8'))

describe('the list of job sources', () => {
  it('is valid: unique ids, known platforms and archetypes', () => {
    expect(validate(data)).toEqual([])
    expect(data.companies.length).toBeGreaterThan(100)
  })
  it('reports a bad entry instead of accepting it', () => {
    const bad = { companies: [{ id: 'x:y', ats: 'workday', token: 'y', name: '', archetype: 'huge', active: 'yes' }] }
    expect(validate(bad).length).toBeGreaterThanOrEqual(4)
  })
  it('every platform in the list has an adapter that builds a board address', () => {
    for (const a of ATS) expect(boardUrl({ ats: a, token: 'acme' })).toContain('acme')
    expect(ARCHETYPES).toContain('scaleup')
  })
  it('writes an idempotent upsert for the whole list', () => {
    const sql = toSql({ companies: [{ id: 'lever:o\'brien', ats: 'lever', token: 'o\'brien', name: 'O\'Brien', archetype: 'scaleup', active: true }] })
    expect(sql).toContain('on conflict (id) do update')
    expect(sql).toContain("'O''Brien'")
  })
})

describe('the target list', () => {
  const targets = JSON.parse(readFileSync(new URL('../supabase/job-sources/target-companies.json', import.meta.url), 'utf8')).companies
  it('is exhaustive and every tracked row points at a real board', () => {
    expect(targets.length).toBeGreaterThanOrEqual(200)
    const ids = new Set(data.companies.map((c: { id: string }) => c.id))
    for (const t of targets as { name: string; board: string | null; status: string }[]) {
      expect(t.status, t.name).toBe(t.board ? 'tracked' : 'needs board')
      if (t.board) expect(ids.has(t.board), `${t.name} -> ${t.board}`).toBe(true)
    }
  })
  it('has no company twice', () => {
    const names = targets.map((t: { name: string }) => t.name.toLowerCase())
    expect(new Set(names).size).toBe(names.length)
  })
})

describe('finding a company\'s board', () => {
  it('guesses tokens from the name, website and slug', () => {
    expect(tokenGuesses('Pine Labs')).toContain('pinelabs')
    expect(candidateTokens({ name: 'Acme Robotics Inc', website: 'https://www.acmebots.com/about', slug: 'acme-robotics' })).toEqual(expect.arrayContaining(['acmeroboticsinc', 'acmerobotics', 'acmebots']))
  })
  it('accepts Workday tokens as tenant/wdN/site only', () => {
    const w = (token: string) => ({ companies: [{ id: `workday:${token}`, ats: 'workday', token, name: 'X', archetype: 'scaleup', active: true }] })
    expect(validate(w('wf/wd1/WellsFargoJobs'))).toEqual([])
    expect(validate(w('wf'))).not.toEqual([])
  })
})

describe('boardIds', () => {
  it('lists every open role on each platform, whatever its age, and skips unlisted ones', () => {
    expect(boardIds('greenhouse', { jobs: [{ id: 1 }, { id: 2 }] }, 'acme')).toEqual(['greenhouse:acme:1', 'greenhouse:acme:2'])
    expect(boardIds('lever', [{ id: 'a' }], 'acme')).toEqual(['lever:acme:a'])
    expect(boardIds('ashby', { jobs: [{ id: 'x' }, { id: 'y', isListed: false }] }, 'acme')).toEqual(['ashby:acme:x'])
    expect(boardIds('lever', null, 'acme')).toEqual([])
  })
})

describe('the master list of product companies', () => {
  const master = JSON.parse(readFileSync(new URL('../supabase/job-sources/product-companies.json', import.meta.url), 'utf8')).companies as { name: string; tier: string; board: string | null; status: string }[]
  const excluded = JSON.parse(readFileSync(new URL('../supabase/job-sources/excluded-companies.json', import.meta.url), 'utf8')).companies as { name: string }[]
  const key = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '')
  it('holds 1,000+ companies, each with a tier, and every wired one points at a real source', () => {
    expect(master.length).toBeGreaterThan(1000)
    const ids = new Set(data.companies.map((c: { id: string }) => c.id))
    for (const m of master) {
      expect(['A', 'B', 'C'], m.name).toContain(m.tier)
      expect(m.status, m.name).toBe(m.board ? 'wired' : 'needs board')
      if (m.board) expect(ids.has(m.board), `${m.name} -> ${m.board}`).toBe(true)
    }
  })
  it('has no company twice, and none of the left-out services and consulting firms', () => {
    const names = master.map((m) => key(m.name))
    expect(new Set(names).size).toBe(names.length)
    const out = new Set(excluded.map((e) => key(e.name)))
    expect(master.filter((m) => out.has(key(m.name)))).toEqual([])
  })
  it('wires at least 800 sources, and every careers page address is https', () => {
    expect(data.companies.length).toBeGreaterThan(800)
    for (const c of data.companies.filter((x: { ats: string }) => x.ats === 'careers')) expect(c.token).toMatch(/^https:\/\//)
  })
})
