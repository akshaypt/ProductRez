import { describe, expect, it } from 'vitest'
import { dayLabel } from '../src/lib/util'

describe('how long ago a role was posted', () => {
  const now = new Date(2026, 10, 29, 10, 0) // 29 Nov, 10:00 local
  it('says Today, Yesterday or 2 days ago, never hours', () => {
    expect(dayLabel(new Date(2026, 10, 29, 9, 55).toISOString(), now)).toBe('Today')
    expect(dayLabel(new Date(2026, 10, 29, 0, 5).toISOString(), now)).toBe('Today')
    expect(dayLabel(new Date(2026, 10, 28, 23, 0).toISOString(), now)).toBe('Yesterday') // 11 hours ago, but yesterday's date
    expect(dayLabel(new Date(2026, 10, 28, 8, 0).toISOString(), now)).toBe('Yesterday')
    expect(dayLabel(new Date(2026, 10, 27, 12, 0).toISOString(), now)).toBe('2 days ago')
    expect(dayLabel(new Date(2026, 10, 26, 23, 30).toISOString(), now)).toBe('2 days ago') // never a fourth label
  })
  it('treats a future time (clock difference) as today', () => {
    expect(dayLabel(new Date(2026, 10, 29, 12, 0).toISOString(), now)).toBe('Today')
  })
})
