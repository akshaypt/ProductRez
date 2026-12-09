import { describe, expect, it } from 'vitest'
import { reviewBullet } from '../src/engine/bullets.ts'
import { scoreResume } from '../src/engine/score.ts'
import { parseResume } from '../src/parser/parse.ts'

const NOW = new Date('2026-12-09')
const resume = (roles: string, extra = '') => `Kiran Rao
kiran.rao@example.com | +91 98450 11111 | Pune, India | linkedin.com/in/kiranrao
${extra}
EXPERIENCE
${roles}

EDUCATION
B.E., Computer Engineering, Pune University  2015 - 2019

SKILLS
SQL, Amplitude, Figma, Jira`

const OUTCOME_ROLES = `Product Manager, ShopKart  Jan 2021 - Present
- Interviewed 40 sellers and redesigned listing flow, lifting listing completion from 52% to 71% in Q3.
- Prioritized a checkout rebuild over loyalty, cutting payment drop-off by 18% and adding Rs 4 Cr monthly GMV.
- Ran 6 pricing A/B tests that raised seller subscription conversion from 3.1% to 4.4% while holding churn flat.
- Aligned 4 engineering squads and finance on the payouts roadmap, reducing settlement time from 3 days to 1 day.`

const ACTIVITY_ROLES = `Product Manager, ShopKart  Jan 2021 - Present
- Conducted 40+ user interviews across 3 cities for the seller app.
- Wrote 25 PRDs and 120 user stories for 4 engineering squads.
- Ran 18 sprint reviews with 12 stakeholders over 9 months.
- Managed a backlog of 300+ tickets in Jira across 2 teams.`

describe('impact: a number is a result only when it shows a change', () => {
  it('scores a bare count of activity like a scope bullet, not like a result', () => {
    expect(reviewBullet('Wrote 25 PRDs and 120 user stories for 4 engineering squads.', 'experience', 'PM', 0, true).impact).toBe(1)
    expect(reviewBullet('Attended 50+ customer calls with 6 enterprise accounts.', 'experience', 'PM', 0, true).impact).toBe(1)
  })
  it('still counts the activity number as quantified', () => {
    expect(reviewBullet('Ran 18 sprint reviews with 12 stakeholders over 9 months.', 'experience', 'PM', 0, true).hasMetric).toBe(true)
  })
  it('keeps full credit for changes, percentages and money amounts', () => {
    expect(reviewBullet('Lifted activation from 31% to 47% in Q3.', 'experience', 'PM', 0, true).impact).toBe(3)
    expect(reviewBullet('Shipped UPI autopay, growing recurring payment volume 2.4x in two quarters.', 'experience', 'PM', 0, true).impact).toBeGreaterThanOrEqual(2)
    expect(reviewBullet('Launched a seller ads product contributing Rs 4 Cr in monthly revenue.', 'experience', 'PM', 0, true).impact).toBeGreaterThanOrEqual(2)
  })
  it('gives unfilled rewrite blanks no credit as numbers', () => {
    const b = reviewBullet('Shipped the onboarding flow, lifting [metric] from [baseline] to [result] in [timeframe]', 'experience', 'PM', 0, true)
    expect(b.hasMetric).toBe(false)
    expect(b.hasBaselineDelta).toBe(false)
    expect(b.flags).toContain('no-metric')
    expect(b.text).toContain('[metric]')
  })
  it('puts a resume of activity counts well below the same roles written as outcomes', () => {
    const activity = scoreResume({ text: resume(ACTIVITY_ROLES), source: 'paste' }, NOW)
    const outcome = scoreResume({ text: resume(OUTCOME_ROLES), source: 'paste' }, NOW)
    expect(outcome.overall - activity.overall).toBeGreaterThanOrEqual(20)
    expect(activity.grade).not.toBe('ship')
  })
})

describe('years of experience', () => {
  it('counts both ends of a month range: Jan 2023 – Dec 2024 is two years, so the person is a PM, not an APM', () => {
    const text = resume(`Product Manager, Notely  Jan 2023 - Dec 2024
- Launched shared workspaces, lifting weekly active teams from 1,200 to 2,050 in two quarters.
- Ran onboarding experiments that raised day-7 retention from 22% to 29%.`)
    const r = scoreResume({ text, source: 'paste' }, NOW)
    expect(r.parsed.experience[0].months).toBe(24)
    expect(r.contextUsed.pmExperience).toBe('2_5')
    expect(r.contextUsed.detectedLevel).toBe('pm')
  })
  it('does not add up a side project and a PM job that ran at the same time', () => {
    const text = resume(`Product Manager, FinEdge  Jan 2022 - Present
- Launched a credit line product that grew active borrowers from 8,000 to 21,000 in 3 quarters.
Founder, BudgetBuddy  Jan 2022 - Present
- Built a budgeting app used by 3,000 people, growing monthly actives 15% month over month.`)
    const r = scoreResume({ text, source: 'paste' }, NOW)
    expect(r.contextUsed.totalYears).toBeLessThan(5.5)
    expect(r.contextUsed.pmExperience).not.toBe('8_plus')
  })
})

describe('dates as people write them', () => {
  const header = (dates: string) => {
    const r = parseResume(resume(`Product Manager, Acme  ${dates}\n- Launched a checkout flow that lifted conversion from 3% to 4% in Q2.`), NOW)
    return r.data.experience[0]
  }
  it('reads "Till date" and "To date" as Present', () => {
    expect(header('Jan 2021 – Till date').end).toBe('Present')
    expect(header('Jan 2021 to date').end).toBe('Present')
  })
  it("reads two-digit years and ISO months", () => {
    expect(header("Jan '21 - Dec '22")).toMatchObject({ start: 'Jan 2021', end: 'Dec 2022', months: 24 })
    expect(header('Jan 21 - Dec 22')).toMatchObject({ start: 'Jan 2021', end: 'Dec 2022' })
    expect(header('2021-01 - 2022-12')).toMatchObject({ start: 'Jan 2021', end: 'Dec 2022', months: 24 })
  })
  it('keeps a plain year range as a year range', () => {
    expect(header('2019 - 2021')).toMatchObject({ start: '2019', end: '2021', months: 24 })
  })
})

describe('resumes from outside product management', () => {
  const QA = resume(`QA Engineer, Infosys Ltd  Aug 2015 - Present
- Built a Selenium and Java automation suite covering 60 regression scenarios, cutting regression time from 3 days to 1 day.
- Tested REST APIs with Postman and wrote SQL queries to validate data across 3 microservices.
- Led a team of 4 testers and owned the test strategy for the payments release.
- Reduced escaped defects by 35% by adding contract tests to the release pipeline.`)
  it('never scores above the top of the band its "Not a PM resume yet" label puts it in', () => {
    const r = scoreResume({ text: QA, source: 'paste' }, NOW)
    expect(r.contextUsed.isPmResume).toBe(false)
    expect(r.overall).toBeLessThanOrEqual(67)
  })
  it('treats a resume with a PM title as a PM resume even when its dates cannot be read', () => {
    const text = resume(`Product Manager, Acme  (current role)
- Launched a checkout flow that lifted conversion from 3% to 4.2% in Q2 across 40,000 orders.`)
    expect(scoreResume({ text, source: 'paste' }, NOW).contextUsed.isPmResume).toBe(true)
  })
})

describe('buzzwords are whole words', () => {
  it('does not call Gurugram or dynamic pricing fluff', () => {
    const text = resume(`Product Manager, ShopKart  Jan 2021 - Present
- Launched dynamic pricing for sellers, lifting margin from 8% to 11% in Q2.
- Interviewed 40 sellers and redesigned listing flow, lifting listing completion from 52% to 71% in Q3.`).replace('Pune, India', 'Gurugram, India')
    const r = scoreResume({ text, source: 'paste' }, NOW)
    expect(r.findings.some((f) => f.kbRuleId === 'buzzwords')).toBe(false)
  })
  it('still catches real fluff', () => {
    const text = resume(OUTCOME_ROLES, '\nSUMMARY\nResults-driven, visionary product leader and self-starter.\n')
    const r = scoreResume({ text, source: 'paste' }, NOW)
    expect(r.findings.find((f) => f.kbRuleId === 'buzzwords')?.title).toMatch(/results-driven/)
  })
})
