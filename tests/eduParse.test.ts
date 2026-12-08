import { describe, expect, it } from 'vitest'
import { parseResume as parseV2, schoolAndDegree } from '@ats'
import { parseResume as parseWriter } from '@scoring'

const resume = (education: string) => `Jane Doe
jane@example.com

EXPERIENCE
Product Manager | Acme | Jan 2020 - Present
• Translate business needs into requirements and user stories, and plan sprints and releases with the engineering team.
Engineering leadership
• Lead development of the Android app (Kotlin, Java) and the new Flutter app for iOS and Android.

EDUCATION
${education}
`

const cases: [string, string, string][] = [
  // [education text, school, degree]
  ['Bachelor of Engineering, Information Technology\nDon Bosco Institute of Technology (DBIT), University of Mumbai | 2015 - 2018', 'Don Bosco Institute of Technology (DBIT), University of Mumbai', 'Bachelor of Engineering, Information Technology'],
  ['Don Bosco Institute of Technology (DBIT), University of Mumbai | 2015 - 2018\nBachelor of Engineering, Information Technology', 'Don Bosco Institute of Technology (DBIT), University of Mumbai', 'Bachelor of Engineering, Information Technology'],
  ['MBA, IIM Ahmedabad | 2019 - 2021', 'IIM Ahmedabad', 'MBA'],
  ['IIT Delhi | B.Tech, Computer Science | 2012 - 2016', 'IIT Delhi', 'B.Tech, Computer Science'],
  ['Harvard University, Cambridge, MA\nMS in Computer Science 2014 - 2016', 'Harvard University, Cambridge, MA', 'MS in Computer Science'],
  ['B.E. Computer Science - BITS Pilani - 2012 - 2016', 'BITS Pilani', 'B.E. Computer Science'],
  ['Stanford University\nB.S. Economics\n2010 - 2014', 'Stanford University', 'B.S. Economics'],
]

describe('education: school and degree in any order', () => {
  for (const [text, school, degree] of cases) {
    it(text.split('\n')[0], () => {
      for (const parse of [parseV2, parseWriter]) {
        const e = parse(resume(text)).data.education[0]
        expect({ school: e.school, degree: e.degree }).toEqual({ school, degree })
      }
    })
  }
  it('falls back to school first when the words do not tell', () => {
    expect(schoolAndDegree(['Acme Leadership Program', 'Cohort 3'])).toEqual({ school: 'Acme Leadership Program', degree: 'Cohort 3' })
  })
})

describe('a label inside a role', () => {
  it('is not glued onto the bullet above it and does not start a new role', () => {
    for (const parse of [parseV2, parseWriter]) {
      const x = parse(resume('Stanford University\nB.S. Economics')).data.experience
      expect(x).toHaveLength(1)
      expect(x[0].bullets).toHaveLength(2)
      expect(x[0].bullets[0].endsWith('with the engineering team.')).toBe(true)
    }
  })
  it('still joins a genuinely wrapped bullet', () => {
    const t = resume('Stanford University').replace('the engineering team.', 'the engineering team and the\nDesign Council')
    expect(parseV2(t).data.experience[0].bullets[0]).toMatch(/engineering team and the Design Council/)
  })
})
