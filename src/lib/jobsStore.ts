import type { Api, Job } from './types'

// The list is kept in memory so opening a role and coming back does not reload it, and a role page opens at once.
let cache: { uid: string; at: number; jobs: Job[] } | null = null
const FRESH_MS = 10 * 60 * 1000

export const cachedJobs = (uid: string): Job[] | null => (cache && cache.uid === uid ? cache.jobs : null)
export async function loadJobs(api: Api, uid: string, force = false): Promise<Job[]> {
  if (!force && cache && cache.uid === uid && Date.now() - cache.at < FRESH_MS) return cache.jobs
  const jobs = await api.listJobs()
  cache = { uid, at: Date.now(), jobs }
  return jobs
}
