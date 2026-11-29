import { describe, expect, it } from 'vitest'
import { parseResume } from '../src/parser/parse'

const resume = (head: string) => `Akshay Teli\n${head}\n\nEXPERIENCE\nSenior Product Manager, Acme\nJan 2021 - Present\n- Shipped a thing that grew revenue 20% in 6 months\n`

describe('contact links', () => {
  it('never reads the domain of an email address as a website', () => {
    const r = parseResume(resume('akshay.teli.001@gmail.com | +91 95914 61981 | linkedin.com/in/akshayteli'))
    expect(r.data.basics.email).toBe('akshay.teli.001@gmail.com')
    expect(r.data.basics.website).toBe('')
    expect(r.data.basics.portfolio).toBe('')
  })
  it('keeps a GitHub link as GitHub, not as a website', () => {
    const r = parseResume(resume('a@gmail.com | github.com/akshayt | linkedin.com/in/akshayteli'))
    expect(r.data.basics.github).toMatch(/github\.com\/akshayt/)
    expect(r.data.basics.website).toBe('')
  })
  it('still finds a real personal site', () => {
    const r = parseResume(resume('a@gmail.com | akshay.design'))
    expect(r.data.basics.website || r.data.basics.portfolio).toContain('akshay.design')
  })
})

import { marketFromLocation } from '../src/engine/jobs'
describe('remote roles open only to another country are not "remote anywhere"', () => {
  it('drops Canada-only and other single-country remote roles', () => {
    for (const l of ['Toronto - Remote; Ontario - Remote', 'Remote - Canada', 'Remote, Philippines', 'Remote (Europe)', 'Vancouver, BC - Remote', 'Remote - Colombia'])
      expect(marketFromLocation(l).market, l).toBe('other')
  })
  it('keeps US, India and worldwide remote roles', () => {
    expect(marketFromLocation('Remote').market).toBe('remote_global')
    expect(marketFromLocation('Remote - Worldwide').market).toBe('remote_global')
    expect(marketFromLocation('New York - Remote; Toronto - Remote').market).toBe('us')
    expect(marketFromLocation('Remote, India').market).toBe('india')
  })
})
