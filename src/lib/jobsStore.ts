import type { Api, Job } from './types'
import { citiesOf } from './cities'

/** The same role often arrives twice (two requisitions, or a board and a feed). Keeps one per company, title and city, preferring the newest posting. */
export function dedupeJobs(jobs: Job[]): Job[] {
  const when = (j: Job) => new Date(j.postedAt ?? j.postedOn ?? 0).getTime() || 0
  const best = new Map<string, Job>()
  for (const j of jobs) {
    const key = [j.company, j.title, citiesOf(j.location || '')[0] ?? (j.location || j.country || '')].map((s) => String(s).toLowerCase().replace(/\s+/g, ' ').trim()).join('|')
    const cur = best.get(key)
    if (!cur || when(j) > when(cur)) best.set(key, j)
  }
  const keep = new Set(best.values())
  return jobs.filter((j) => keep.has(j))
}

// The list is kept in memory so opening a role and coming back does not reload it, and a role page opens at once.
let cache: { uid: string; at: number; jobs: Job[] } | null = null
const FRESH_MS = 10 * 60 * 1000

export const cachedJobs = (uid: string): Job[] | null => (cache && cache.uid === uid ? cache.jobs : null)
export async function loadJobs(api: Api, uid: string, force = false): Promise<Job[]> {
  if (!force && cache && cache.uid === uid && Date.now() - cache.at < FRESH_MS) return cache.jobs
  const jobs = dedupeJobs(await api.listJobs())
  cache = { uid, at: Date.now(), jobs }
  return jobs
}
