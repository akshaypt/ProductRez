import type { LearningPath } from './types'

// Each learning path has its own page at /learn/<slug>. Older links used /learn?path=<id>: vercel.json sends those to the
// new address on a full page load, and the Library pages do the same for links followed inside the app.

export const pathHref = (p: { slug: string }) => `/learn/${p.slug}`

/** The path slug in an address like /learn/ai-pm; null on the Library's own page. */
export function slugOf(pathname: string): string | null {
  const m = /^\/learn\/([^/]+)\/?$/.exec(pathname)
  if (!m) return null
  try { return decodeURIComponent(m[1]) } catch { return m[1] }
}

export const resourceCount = (p: LearningPath) => p.steps.reduce((n, s) => n + s.ids.length, 0)

/** The path page's search description, with the number of resources filled in. */
export const metaDescription = (p: LearningPath) => p.metaDescription.replace('{n}', String(resourceCount(p)))
