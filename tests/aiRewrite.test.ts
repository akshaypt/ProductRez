import { describe, expect, it } from 'vitest'
import { reviewBullet } from '@ats'
import { fillForScore, hasPlaceholder, placeholderSpots } from '../src/lib/placeholders'
import { summaryContext } from '../src/lib/summaryContext'
import { emptyResume, sampleResume } from '../src/lib/resume'
import { localRewrite, localSummary } from '../src/lib/rewrite'

describe('placeholders', () => {
  it('scores a rewrite as it will read once the blanks hold real numbers', () => {
    const b = 'Led an onboarding redesign with design and engineering, lifting new-user activation from [X%] to [Y%] within [N] weeks'
    expect(fillForScore(b)).toContain('12%')
    expect(reviewBullet(fillForScore(b), 'experience', 'Product Manager', 0, true).impact).toBe(3)
  })
  it('fills units and money sensibly', () => {
    expect(fillForScore('for [N users]')).toBe('for 5 users')
    expect(fillForScore('saving [$X]')).toBe('saving $10k')
  })
  it('finds the sections that still have blanks', () => {
    const d = emptyResume()
    expect(placeholderSpots(d)).toEqual([])
    d.summary = 'PM with [N] years'
    d.experience = [{ id: 'a', company: 'Acme', title: 'PM', location: '', start: '2020', end: 'Present', bullets: ['Lifted activation by [X%]'] }]
    expect(placeholderSpots(d)).toEqual(['summary', 'experience'])
  })
  it('offline scaffolds keep their blanks', () => {
    expect(hasPlaceholder(localRewrite('Worked on onboarding revamp with design')[0])).toBe(true)
    expect(localSummary('', { headline: 'Product Manager', years: 6, roles: [], highlights: [], skills: '' })).toMatch(/^Product Manager with 6\+ years/)
  })
})

describe('summaryContext', () => {
  it('works out years from role dates and keeps only real proof points', () => {
    const d = sampleResume('us')
    const c = summaryContext(d, 2026)
    expect(c.roles.length).toBeGreaterThan(0)
    expect(c.highlights.every((h) => /\d/.test(h) && !hasPlaceholder(h))).toBe(true)
    expect(c.years === null || c.years >= 1).toBe(true)
  })
  it('counts from the earliest start to the latest end', () => {
    const d = emptyResume()
    d.experience = [
      { id: 'a', company: 'A', title: 'PM', location: '', start: 'Jan 2019', end: 'Present', bullets: [] },
      { id: 'b', company: 'B', title: 'APM', location: '', start: '2016', end: '2018', bullets: [] },
    ]
    expect(summaryContext(d, 2026).years).toBe(10)
  })
})
