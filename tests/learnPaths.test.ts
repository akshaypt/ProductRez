import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import library from '../src/data/resources.json'
import { PATHS } from '../src/components/lp/homeCopy'
import { metaDescription, pathHref, resourceCount, slugOf } from '../src/lib/learnPaths'
import type { LearningPath } from '../src/lib/types'

const paths = (library as unknown as { paths: LearningPath[] }).paths
const vercel = JSON.parse(readFileSync('vercel.json', 'utf8')) as {
  rewrites: { source: string; destination: string }[]
  redirects: { source: string; has?: { type: string; key: string; value: string }[]; destination: string; permanent: boolean }[]
}

describe('learning path pages', () => {
  it('gives every path its own clean, unique address', () => {
    const slugs = paths.map((p) => p.slug)
    expect(new Set(slugs).size).toBe(slugs.length)
    for (const s of slugs) expect(s).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/)
    expect(pathHref(paths[0])).toBe(`/learn/${paths[0].slug}`)
  })

  it('reads the path back from the address', () => {
    expect(slugOf('/learn/ai-pm')).toBe('ai-pm')
    expect(slugOf('/learn/ai-pm/')).toBe('ai-pm')
    expect(slugOf('/learn')).toBeNull()
    expect(slugOf('/learn/')).toBeNull()
    expect(slugOf('/learning/ai-pm')).toBeNull()
  })

  it('has a search title and description of a length search engines show', () => {
    for (const p of paths) {
      expect(p.metaTitle.endsWith(' | ProductRez')).toBe(true)
      expect(p.metaDescription).toContain('{n}')
      const d = metaDescription(p)
      expect(d).toContain(String(resourceCount(p)))
      expect(d.length).toBeGreaterThanOrEqual(50)
      expect(d.length).toBeLessThanOrEqual(160)
    }
  })

  it('keeps the home page copy of the paths in step with the library', () => {
    for (const h of PATHS) {
      const p = paths.find((x) => x.id === h.id)
      expect(p, h.id).toBeDefined()
      expect({ slug: h.slug, title: h.title, blurb: h.blurb, weeks: h.weeks }).toEqual({ slug: p!.slug, title: p!.title, blurb: p!.blurb, weeks: p!.weeks })
    }
  })

  it('serves each path page and sends old ?path= links to it', () => {
    for (const p of paths) {
      expect(vercel.rewrites).toContainEqual({ source: `/learn/${p.slug}`, destination: `/learn/${p.slug}.html` })
      expect(vercel.redirects).toContainEqual({ source: '/learn', has: [{ type: 'query', key: 'path', value: p.id }], destination: `/learn/${p.slug}`, permanent: true })
    }
    // page rewrites come before the app's catch-all
    const catchAll = vercel.rewrites.findIndex((r) => r.destination === '/app.html')
    const last = Math.max(...paths.map((p) => vercel.rewrites.findIndex((r) => r.source === `/learn/${p.slug}`)))
    expect(last).toBeLessThan(catchAll)
  })
})
