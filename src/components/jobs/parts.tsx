import { skillLabel } from '@ats'
import type { Job } from '../../lib/types'
import { Icon } from '../Icon'
import { useApp } from '../../state/app'
import { useViewed } from '../../lib/viewedJobs'
import { dayLabel } from '../../lib/util'
import { LEVELS as LEVEL_OPTIONS } from '../../lib/g/data'

/** The same four level names as the score page, onboarding and the account page. */
export const LEVELS = Object.fromEntries(LEVEL_OPTIONS.map((l) => [l.v, l.label])) as Record<'apm' | 'pm' | 'senior' | 'lead', string>
export const MODES = { remote: 'Remote', hybrid: 'Hybrid', onsite: 'On-site' } as const
export const money = (j: Job) => (j.salary ? (j.salary.currency === 'INR' ? `₹${j.salary.min}–${j.salary.max}L` : `$${j.salary.min}–${j.salary.max}k`) : null)
const hue = (s: string) => { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) % 360; return h }

/** Roles from an open job feed (not a company's own board) carry the feed's name, which we must show and link to. */
export const FEED_NAMES: Record<string, { name: string; url: string; short: boolean }> = {
  adzuna: { name: 'Adzuna', url: 'https://www.adzuna.com', short: true },
  himalayas: { name: 'Himalayas', url: 'https://himalayas.app', short: false },
  remoteok: { name: 'Remote OK', url: 'https://remoteok.com', short: false },
}
export const feedOf = (j: Job) => FEED_NAMES[j.id.split(':')[0]] ?? null

export function Logo({ company, big }: { company: string; big?: boolean }) {
  return <div className={`jc-logo ${big ? 'big' : ''}`} style={{ ['--h' as string]: hue(company) }} aria-hidden="true">{company.slice(0, 1).toUpperCase()}</div>
}

/** "Remote - US" already says remote, so the work-mode chip is dropped when the location carries it. */
export function Facts({ job }: { job: Job }) {
  const { user } = useApp()
  const { isViewed } = useViewed(user?.id)
  const mode = job.workMode ? MODES[job.workMode] : null
  const inLoc = !!mode && (job.location || '').toLowerCase().includes(mode.toLowerCase())
  return (
    <div className="jc-facts">
      {mode && !inLoc && <span className="chip">{mode}</span>}
      {job.level && <span className="chip">{LEVELS[job.level]}</span>}
      {money(job) && <span className="chip good">{money(job)}</span>}
      <span className="chip"><Icon name="clock" size={12} /> {dayLabel(job.postedAt ?? job.postedOn)}</span>
      {feedOf(job) && <span className="chip" title={`This role comes from ${feedOf(job)!.name}`}>via {feedOf(job)!.name}</span>}
      {isViewed(job.id) && <span className="chip viewed" title="You clicked Apply on this role"><Icon name="check" size={12} /> Viewed</span>}
      {job.sample && <span className="chip warn">sample</span>}
    </div>
  )
}

/** Turns the plain-text posting into headings, bullets and paragraphs. */
export function Posting({ text }: { text: string }) {
  // Some boards put the bullet mark on its own line, with the sentence on the next one: join them.
  const lines = text.replace(/^\s*about the (role|job|position)\s*:?\s*\n/i, '').replace(/(^|\n)\s*[•·▪]\s*\n+\s*/g, '$1• ').split('\n').map((l) => l.trim())
  const out: React.ReactNode[] = []
  let bullets: string[] = []
  const flush = () => { if (bullets.length) { out.push(<ul key={`u${out.length}`}>{bullets.map((b, i) => <li key={i}>{b}</li>)}</ul>); bullets = [] } }
  lines.forEach((l, i) => {
    if (!l) { flush(); return }
    if (l.startsWith('•')) { bullets.push(l.replace(/^•\s*/, '')); return }
    flush()
    const next = lines.slice(i + 1).find(Boolean)
    const heading = l.length <= 60 && !/[.!?]$/.test(l) && !!next
    out.push(heading ? <h4 key={`h${i}`}>{l.replace(/:$/, '')}</h4> : <p key={`p${i}`}>{l}</p>)
  })
  flush()
  return <div className="posting">{out}</div>
}

export function Skills({ job }: { job: Job }) {
  if (!job.match) return null
  const { matched, missing } = job.match
  const total = matched.length + missing.length
  if (total === 0) return null
  // three signals at most (two skills the person has and one they lack, or three of one kind) so cards stay quick to scan
  const m = matched.slice(0, missing.length ? 2 : 3)
  const x = missing.slice(0, 3 - m.length)
  return (
    <div className="jc-skills" aria-label="Skills this role asks for">
      {m.map((k) => <span key={k} className="sk have"><Icon name="check" size={11} /> {skillLabel(k)}</span>)}
      {x.map((k) => <span key={k} className="sk lack">{skillLabel(k)}</span>)}
      {total > m.length + x.length && <span className="sk more">+{total - m.length - x.length}</span>}
    </div>
  )
}

export function Score({ job }: { job: Job }) {
  if (!job.match) return null
  const s = job.match.score
  const tone = s >= 70 ? 'good' : s >= 45 ? 'mid' : 'low'
  return <div className={`jc-score ${tone}`} title="Skills, focus, pay and freshness compared with your latest resume"><b>{s}%</b><span>match</span></div>
}
