import type { ResumeData } from '@scoring'
import { uid } from './util'

export const emptyResume = (): ResumeData => ({
  basics: { name: '', headline: '', email: '', phone: '', location: '', linkedin: '', website: '' },
  summary: '',
  experience: [{ id: uid(), company: '', title: '', location: '', start: '', end: '', bullets: ['', '', ''] }],
  projects: [],
  education: [{ id: uid(), school: '', degree: '', location: '', start: '', end: '', details: '' }],
  skills: [{ id: uid(), label: 'Product', items: '' }],
  extras: [],
})

const sampleUS = (): ResumeData => ({
  basics: { name: 'Alex Morgan', headline: 'Senior Product Manager · Payments & AI', email: 'alex.morgan@example.com', phone: '+1 (415) 555-0142', location: 'San Francisco, CA', linkedin: 'linkedin.com/in/alexmorgan', website: '' },
  summary: 'Product manager who has taken two B2B payments products from 0 to $40M ARR. Strong in experimentation, pricing and LLM-powered automation.',
  experience: [
    {
      id: uid(), company: 'Northwind Pay', title: 'Senior Product Manager', location: 'San Francisco, CA', start: 'Jan 2021', end: 'Present',
      bullets: [
        'Owned the merchant onboarding roadmap across 3 squads; redesigned KYC after 40 customer interviews, lifting activation from 38% to 61% in two quarters',
        'Launched usage-based pricing for 12,000 SMB accounts, adding $6.2M ARR and cutting churn from 5.1% to 3.8% via a 6-week A/B test',
        'Built an LLM-assisted support copilot with Engineering and Support that deflected 27% of tickets and saved $1.1M annually',
      ],
    },
    {
      id: uid(), company: 'Halcyon Labs', title: 'Product Manager', location: 'Seattle, WA', start: 'Mar 2018', end: 'Dec 2020',
      bullets: [
        'Shipped a self-serve billing portal for 8,000 customers, reducing support tickets 35% in 90 days',
        'Ran 14 checkout experiments with SQL and Amplitude, improving conversion 12% (3.1% to 3.5%)',
      ],
    },
    {
      id: uid(), company: 'Brightpath', title: 'Associate Product Manager', location: 'Austin, TX', start: 'Jul 2016', end: 'Feb 2018',
      bullets: [
        'Launched the first mobile checkout flow, driving 18% of revenue within two quarters',
        'Wrote 40+ PRDs and ran weekly user interviews that reshaped the onboarding roadmap',
      ],
    },
  ],
  projects: [
    { id: uid(), name: 'Pricing Lab', tag: 'Side project', link: 'pricinglab.example.com', bullets: ['Built a pricing-experiment simulator used by 1,500 PMs; featured in a product newsletter'] },
  ],
  education: [{ id: uid(), school: 'University of California, Berkeley', degree: 'B.S. Computer Science', location: 'Berkeley, CA', start: '2012', end: '2016', details: '' }],
  skills: [
    { id: uid(), label: 'Product', items: 'Roadmapping, Experimentation, Pricing, Customer discovery, Go-to-market' },
    { id: uid(), label: 'Tools', items: 'SQL, Amplitude, Looker, Jira, Figma' },
  ],
  extras: [],
})

const sampleIN = (): ResumeData => ({
  basics: { name: 'Ananya Rao', headline: 'Senior Product Manager · Payments & Lending', email: 'ananya.rao@example.com', phone: '+91 98765 43210', location: 'Bengaluru, India', linkedin: 'linkedin.com/in/ananyarao', website: '' },
  summary: 'Product manager with 7+ years in fintech, taking UPI payments and merchant lending products from 0 to scale. Strong in experimentation, risk and compliance-aware design, and working with engineering, credit and operations teams.',
  experience: [
    {
      id: uid(), company: 'PayNest', title: 'Senior Product Manager', location: 'Bengaluru', start: 'Jun 2021', end: 'Present',
      bullets: [
        'Raised UPI autopay success from 91% to 97.5% across 4M monthly mandates by redesigning retry and fallback flows',
        'Launched a merchant lending product that disbursed Rs.120 Cr in its first year with NPAs held under 1.8%',
        'Cut KYC drop-off from 34% to 12% by moving onboarding to Aadhaar eKYC with DigiLocker',
      ],
    },
    {
      id: uid(), company: 'Kirana Stack', title: 'Product Manager', location: 'Pune', start: 'Mar 2018', end: 'May 2021',
      bullets: [
        'Built GST invoicing for 60,000 retailers, lifting weekly active merchants by 42% in two quarters',
        'Reduced support tickets 28% with a WhatsApp assistant for order and payment queries',
      ],
    },
    {
      id: uid(), company: 'Brightpath Digital', title: 'Associate Product Manager', location: 'Hyderabad', start: 'Jul 2016', end: 'Feb 2018',
      bullets: [
        'Shipped the first UPI checkout, reaching 22% of app payments within three months',
        'Ran weekly merchant interviews that reshaped the onboarding roadmap',
      ],
    },
  ],
  projects: [
    { id: uid(), name: 'UPI Pulse', tag: 'Side project', link: 'upipulse.example.com', bullets: ['Built a public dashboard of payment success rates by bank, used by 800+ PMs and engineers'] },
  ],
  education: [{ id: uid(), school: 'BITS Pilani', degree: 'B.E. Computer Science', location: 'Pilani, Rajasthan', start: '2012', end: '2016', details: '' }],
  skills: [
    { id: uid(), label: 'Product', items: 'Roadmapping, Experimentation, Lending, Payments, Risk and compliance' },
    { id: uid(), label: 'Tools', items: 'SQL, Mixpanel, Metabase, Jira, Figma' },
  ],
  extras: [],
})

/** A realistic sample resume. Indian by default for people who work in INR, so it reads like their own market. */
export const sampleResume = (market: 'us' | 'in' = 'us'): ResumeData => (market === 'in' ? sampleIN() : sampleUS())

/** Count of unresolved [placeholders] left by the coach scaffolds. */
export function placeholderCount(d: ResumeData): number {
  const all = [d.summary, ...d.experience.flatMap((x) => x.bullets), ...d.projects.flatMap((p) => p.bullets), ...d.extras.flatMap((e) => e.items)]
  return all.reduce((n, s) => n + ((s ?? '').match(/\[[^\]]{1,30}\]/g)?.length ?? 0), 0)
}

export function withIds(d: ResumeData): ResumeData {
  const s = structuredClone(d)
  const b = s.basics as ResumeData['basics'] & { portfolio?: string }
  if (!b.website && b.portfolio) b.website = b.portfolio
  s.experience.forEach((x) => (x.id ||= uid()))
  s.projects.forEach((x) => (x.id ||= uid()))
  s.education.forEach((x) => (x.id ||= uid()))
  s.skills.forEach((x) => (x.id ||= uid()))
  s.extras.forEach((x) => (x.id ||= uid()))
  return s
}

/** True once the person has typed anything that would print. A blank resume has no preview, no PDF and no score. */
export function hasContent(d: ResumeData): boolean {
  const t = (s: unknown) => typeof s === 'string' && s.trim().length > 0
  return Object.values(d.basics ?? {}).some(t) || t(d.summary)
    || d.experience.some((x) => t(x.company) || t(x.title) || x.bullets.some(t))
    || d.projects.some((p) => t(p.name) || p.bullets.some(t))
    || d.education.some((e) => t(e.school) || t(e.degree) || t(e.details))
    || d.skills.some((s) => t(s.items))
    || d.extras.some((e) => e.items.some(t))
}
