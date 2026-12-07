import { describe, expect, it } from 'vitest'
import { parseResume } from '../src/parser/parse'

const tail = `
EXPERIENCE
Senior Product Manager | Acme Payments
Aug 2021 – Present
• Led checkout redesign, lifting conversion 12% across 4 markets
SKILLS
Technical Skills: SQL, Amplitude, Figma
Languages: English, Hindi`

const SUMMARY = 'Product manager with 7 years building B2B payments products, strong in experimentation and pricing.'

describe('summary parsing', () => {
  it('reads a summary under a plain heading', () => {
    expect(parseResume(`Jane Doe\njane@example.com\nSUMMARY\n${SUMMARY}${tail}`).data.summary).toBe(SUMMARY)
  })
  it.each(['Profile Summary', 'PROFESSIONAL PROFILE', 'Career Objective', 'Summary of Qualifications', 'About Me', 'Professional Overview', 'Summary:'])('reads a summary under "%s"', (h) => {
    expect(parseResume(`Jane Doe\njane@example.com\n${h}\n${SUMMARY}${tail}`).data.summary).toBe(SUMMARY)
  })
  it('reads a heading on the same line as the text', () => {
    expect(parseResume(`Jane Doe\njane@example.com\nSummary: ${SUMMARY}${tail}`).data.summary).toBe(SUMMARY)
  })
  it('reads an unlabelled summary under the contact lines', () => {
    const r = parseResume(`Jane Doe\nSenior Product Manager\njane@example.com | +1 415 555 0100 | linkedin.com/in/janedoe\n${SUMMARY}${tail}`)
    expect(r.data.summary).toBe(SUMMARY)
    expect(r.data.basics.headline).toBe('Senior Product Manager')
  })
  it('does not read a pipe-separated headline as a summary', () => {
    const r = parseResume(`Jane Doe\nSenior Product Manager | Fintech | Payments | Lending products at scale\njane@example.com${tail}`)
    expect(r.data.summary).toBe('')
  })
  it('keeps labelled skill lines in the skills section', () => {
    const r = parseResume(`Jane Doe\njane@example.com\nSUMMARY\n${SUMMARY}${tail}`)
    expect(r.data.skills.map((s) => s.label)).toEqual(['Technical Skills', 'Languages'])
  })
})

describe('other parser fixes', () => {
  it('joins a word hyphenated across lines', () => {
    const r = parseResume(`Jane Doe\njane@example.com${tail.replace('Technical Skills: SQL, Amplitude, Figma', 'Skills: Prod-\nuct Strategy, SQL')}`)
    expect(r.data.skills[0].items).toContain('Product Strategy')
  })
  it('reads a Work Samples link as a profile link, not as education', () => {
    const r = parseResume(`Jane Doe\njane@example.com${tail}\nEDUCATION\nState University\nB.Tech\nWork Samples\nhttps://janedoe.example.app`)
    expect(r.data.education.map((e) => e.school)).toEqual(['State University'])
    expect(r.data.basics.portfolio || r.data.basics.website).toContain('janedoe.example.app')
  })
})
