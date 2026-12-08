import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

// Vercel sends only known addresses to the app (vercel.json); every other address gets the 404 page with a 404 status. So
// each route in src/App.tsx needs its address in vercel.json: a static page of its own (scripts/prerender.ts checks those
// at build time) or the plain app shell.
const APP_ROUTES = ['/score', '/writer', '/jobs', '/jobs/:id', '/pricing', '/account', '/report']
const PAGE_ROUTES = ['/', '/privacy', '/terms', '/ats-resume-checker', '/learn', '/learn/:slug']

describe('routes and vercel.json', () => {
  const vercel = JSON.parse(readFileSync('vercel.json', 'utf8')) as { rewrites: { source: string; destination: string }[] }
  const routes = [...readFileSync('src/App.tsx', 'utf8').matchAll(/<Route path="([^"]+)"/g)].map((m) => m[1]).filter((p) => p !== '*')

  it('lists every route the app has', () => {
    expect(routes.length).toBeGreaterThan(10)
    for (const r of routes) expect([...APP_ROUTES, ...PAGE_ROUTES], `add ${r} to APP_ROUTES (and to vercel.json) or to PAGE_ROUTES`).toContain(r)
  })

  it('sends each app route to the app shell', () => {
    for (const r of APP_ROUTES) expect(vercel.rewrites.some((w) => w.source === r && w.destination === '/app.html'), `vercel.json needs a rewrite from ${r} to /app.html`).toBe(true)
  })

  it('leaves unknown addresses to the 404 page', () => {
    const wide = vercel.rewrites.filter((w) => w.destination.startsWith('/') && /[(*]/.test(w.source))
    expect(wide).toEqual([])
  })
})
