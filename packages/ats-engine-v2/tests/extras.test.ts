import { describe, expect, it } from 'vitest'
import { parseResume, extraTitle } from '../src/parser/parse'

const base = `Akshay Kumar
akshay@example.com | +91 98765 43210
EXPERIENCE
Senior Product Manager | Acme Payments
Aug 2021 – Present
• Led checkout redesign, lifting conversion 12% across 4 markets
`

describe('extra sections', () => {
  it('keeps Certifications and Achievements as their own sections', () => {
    const r = parseResume(`${base}LICENSES & CERTIFICATIONS
• Certified Scrum Product Owner (CSPO), Scrum Alliance, 2022
• Google Analytics Certification, 2021
KEY ACHIEVEMENTS
• CEO Award for Product Excellence, 2023
LANGUAGES
English, Hindi`)
    const t = Object.fromEntries(r.data.extras.map((x) => [x.title, x.items]))
    expect(t.Certifications).toEqual(['Certified Scrum Product Owner (CSPO), Scrum Alliance, 2022', 'Google Analytics Certification, 2021'])
    expect(t.Achievements).toEqual(['CEO Award for Product Excellence, 2023'])
    expect(t.Languages).toEqual(['English, Hindi'])
    expect(r.data.extras.some((x) => x.title === 'Additional')).toBe(false)
  })
  it('names headings', () => {
    expect(extraTitle('Licenses & Certifications:')).toBe('Certifications')
    expect(extraTitle('Key Achievements')).toBe('Achievements')
    expect(extraTitle('PUBLICATIONS')).toBe('Publications')
  })
})
