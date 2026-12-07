import { describe, expect, it } from 'vitest'
import { normalizeHimalayas, normalizeRemoteOk, safeLogo } from '../supabase/functions/_shared/jobs/sources.ts'
import { applySite, logoSources } from '../src/components/jobs/logo'

describe('company logos', () => {
  it('keeps only plain https image links from feeds', () => {
    expect(safeLogo('https://cdn-images.himalayas.app/abc')).toBe('https://cdn-images.himalayas.app/abc')
    expect(safeLogo('http://x.com/a.png')).toBeUndefined()
    expect(safeLogo('javascript:alert(1)')).toBeUndefined()
    expect(safeLogo('https://x.com/a"onerror=1')).toBeUndefined()
    expect(safeLogo(null)).toBeUndefined()
  })
  it('reads the logo from Himalayas and Remote OK', () => {
    const now = Math.floor(Date.now() / 1000)
    const h = normalizeHimalayas({ jobs: [{ title: 'Senior Product Manager', companyName: 'Acme', companyLogo: 'https://cdn-images.himalayas.app/a1', applicationLink: 'https://himalayas.app/companies/acme/jobs/spm', pubDate: now, locationRestrictions: ['India'] }] })
    expect(h[0].logo).toBe('https://cdn-images.himalayas.app/a1')
    const r = normalizeRemoteOk([{ legal: '' }, { id: 1, position: 'Product Manager', company: 'Beta', company_logo: 'https://remoteok.com/assets/b.png', apply_url: 'https://remoteok.com/l/1', date: new Date().toISOString(), location: 'Worldwide' }])
    expect(r[0].logo).toBe('https://remoteok.com/assets/b.png')
  })
  it('uses the company site icon only when Apply goes to the company itself', () => {
    expect(logoSources({ url: 'https://careers.servicenow.com/jobs/1', logo: null })).toEqual(['https://www.google.com/s2/favicons?domain=servicenow.com&sz=128'])
    expect(logoSources({ url: 'https://www.amazon.jobs/jobs/1', logo: null })).toEqual(['https://www.google.com/s2/favicons?domain=amazon.jobs&sz=128'])
    expect(logoSources({ url: 'https://careers.idfcfirst.bank.in/x', logo: null })).toEqual(['https://www.google.com/s2/favicons?domain=idfcfirst.bank.in&sz=128'])
    // job boards, applicant systems and feeds say nothing about the employer's own site
    for (const u of ['https://jobs.lever.co/tala/1', 'https://nvidia.wd5.myworkdayjobs.com/x', 'https://himalayas.app/companies/a/jobs/b', 'https://www.linkedin.com/jobs/view/1', 'https://forms.gle/x', 'https://docs.google.com/forms/x', 'https://www.hirist.com/j/x', 'https://bridgestone1.keka.com/x', 'https://purplle.turbohire.co/x', 'https://rr.jobsyn.org/x', 'https://grnh.se/x'])
      expect(logoSources({ url: u, logo: null })).toEqual([])
    expect(logoSources({ url: 'https://jobs.lever.co/tala/1', logo: 'https://cdn-images.himalayas.app/a1' })).toEqual(['https://cdn-images.himalayas.app/a1'])
  })
  it('names the job site or form when Apply does not go to the employer', () => {
    expect(applySite('https://forms.gle/abc')).toBe('Google Forms')
    expect(applySite('https://docs.google.com/forms/d/x')).toBe('Google Forms')
    expect(applySite('https://www.hirist.com/j/1')).toBe('hirist.com')
    expect(applySite('https://www.amazon.jobs/en/jobs/1')).toBeNull()
    expect(applySite('https://jobs.lever.co/acme/1')).toBeNull()
    expect(applySite('not a url')).toBeNull()
  })
})
