import { describe, expect, it } from 'vitest'
import { parseResume } from '../src/index.ts'

const NOW = new Date('2026-12-01T00:00:00Z')
const roleOf = (header: string) => {
  const text = `Jane Doe\njane@example.com\n\nEXPERIENCE\n${header}\n- Launched a feature that lifted conversion from 10% to 14%\n\nEDUCATION\nB.Tech, Computer Science | IIT Delhi | 2016 - 2020\n`
  const e = parseResume(text, NOW).data.experience[0]
  return { company: e.company, title: e.title, location: e.location }
}

describe('role lines: a place is never the company', () => {
  it('reads "Title Company, City" with no separator', () => {
    expect(roleOf('Software Engineer Finlo, Bengaluru    Jul 2024 - Present')).toEqual({ company: 'Finlo', title: 'Software Engineer', location: 'Bengaluru' })
  })
  it('splits the city off "Company, City" wherever it sits on the line', () => {
    const want = { company: 'Finlo', title: 'Software Engineer', location: 'Bengaluru' }
    expect(roleOf('Software Engineer | Finlo, Bengaluru | Jul 2024 - Present')).toEqual(want)
    expect(roleOf('Finlo, Bengaluru | Software Engineer | Jul 2024 - Present')).toEqual(want)
    expect(roleOf('Software Engineer, Finlo, Bengaluru | Jul 2024 - Present')).toEqual(want)
    expect(roleOf('Finlo | Software Engineer | Bengaluru | Jul 2024 - Present')).toEqual(want)
  })
  it('keeps city, state and country together as the location', () => {
    expect(roleOf('Senior Product Manager at Swiggy, Bengaluru, India    Jan 2022 - Present')).toEqual({ company: 'Swiggy', title: 'Senior Product Manager', location: 'Bengaluru, India' })
    expect(roleOf('Associate Product Manager, Zeta, Hyderabad, Telangana    Jun 2023 - Present')).toEqual({ company: 'Zeta', title: 'Associate Product Manager', location: 'Hyderabad, Telangana' })
    expect(roleOf('Product Manager | Stripe | San Francisco, CA | Jan 2022 - Present')).toEqual({ company: 'Stripe', title: 'Product Manager', location: 'San Francisco, CA' })
    expect(roleOf('Product Manager | Acme | Palo Alto, CA | Jan 2022 - Present')).toEqual({ company: 'Acme', title: 'Product Manager', location: 'Palo Alto, CA' })
  })
  it('reads a company and city line above the title', () => {
    expect(roleOf('Razorpay, Bangalore\tJan 2022 - Present\nProduct Manager')).toEqual({ company: 'Razorpay', title: 'Product Manager', location: 'Bangalore' })
  })
  it('keeps work modes as the location', () => {
    expect(roleOf('Product Manager | Acme Labs | Remote | Jan 2022 - Present')).toEqual({ company: 'Acme Labs', title: 'Product Manager', location: 'Remote' })
  })
  it('does not split levels or team names off a title', () => {
    expect(roleOf('Software Engineer II, Bengaluru    Jul 2024 - Present').title).toBe('Software Engineer II')
    expect(roleOf('Product Manager Growth, Bengaluru    Jul 2024 - Present').title).toBe('Product Manager Growth')
    expect(roleOf('Product Manager, Razorpay    Jan 2022 - Present')).toEqual({ company: 'Razorpay', title: 'Product Manager', location: '' })
  })
})
