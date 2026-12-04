import { describe, expect, it } from 'vitest'
import { dedupeJobs } from '../src/lib/jobsStore'
import type { Job } from '../src/lib/types'

const job = (o: Partial<Job>): Job => ({ id: 'x', title: 'Senior Product Manager', company: 'Amazon', location: 'Bengaluru, Karnataka, India', country: 'IN', url: 'https://e.co', postedAt: '2026-12-01T00:00:00Z', ...o }) as Job

describe('dedupeJobs', () => {
  it('keeps one role per company, title and city, the newest', () => {
    const out = dedupeJobs([job({ id: 'a', postedAt: '2026-12-01T00:00:00Z' }), job({ id: 'b', postedAt: '2026-12-02T00:00:00Z', location: 'Bangalore, India' })])
    expect(out.map((j) => j.id)).toEqual(['b'])
  })
  it('keeps the same title in another city, and other titles', () => {
    const out = dedupeJobs([job({ id: 'a' }), job({ id: 'b', location: 'Pune, India' }), job({ id: 'c', title: 'Product Manager' })])
    expect(out.map((j) => j.id)).toEqual(['a', 'b', 'c'])
  })
  it('keeps the original order', () => {
    expect(dedupeJobs([job({ id: 'a', company: 'A' }), job({ id: 'b', company: 'B' })]).map((j) => j.id)).toEqual(['a', 'b'])
  })
})
