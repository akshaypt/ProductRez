import { useEffect, useState } from 'react'
import { skillLabel } from '@ats'
import type { Job } from '../../lib/types'
import { Icon } from '../Icon'
import { LEVELS as LEVEL_OPTIONS } from '../../lib/g/data'
import { citiesOf } from '../../lib/cities'
import { logoSources } from './logo'

/** The same four level names as the score page, onboarding and the account page. */
export const LEVELS = Object.fromEntries(LEVEL_OPTIONS.map((l) => [l.v, l.label])) as Record<'apm' | 'pm' | 'senior' | 'lead', string>
export const MODES = { remote: 'Remote', hybrid: 'Hybrid', onsite: 'On-site' } as const
export const money = (j: Job) => (j.salary ? (j.salary.currency === 'INR' ? `₹${j.salary.min}–${j.salary.max}L` : `$${j.salary.min}–${j.salary.max}k`) : null)
/** Yearly pay in US dollars, to sort roles by pay across both currencies. */
export const payUsd = (j: Job) => (!j.salary ? -1 : j.salary.currency === 'INR' ? (j.salary.max * 100000) / 85 : j.salary.max * 1000)
const hue = (s: string) => { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) % 360; return h }

/** Roles from an open job feed (not a company's own board) carry the feed's name, which we must show and link to. */
export const FEED_NAMES: Record<string, { name: string; url: string; short: boolean }> = {
  adzuna: { name: 'Adzuna', url: 'https://www.adzuna.com', short: true },
  himalayas: { name: 'Himalayas', url: 'https://himalayas.app', short: false },
  remoteok: { name: 'Remote OK', url: 'https://remoteok.com', short: false },
}
export const feedOf = (j: Job) => FEED_NAMES[j.id.split(':')[0]] ?? null

const COUNTRY = { IN: 'India', US: 'United States', OTHER: 'Anywhere' } as const

/** First city, then "+2 more"; a remote role shows where it is open to. Some sources send 200-character location lists. */
export function shortLocation(j: Pick<Job, 'location' | 'country'>): string {
  const cities = citiesOf(j.location || '')
  if (cities.length) return cities.length > 1 ? `${cities[0]} +${cities.length - 1} more` : cities[0]
  const rest = (j.location || '').replace(/^\s*remote\b[\s,:-]*/i, '').trim()
  if (rest) return rest.length > 34 ? `${rest.slice(0, 32).trim()}…` : rest
  return COUNTRY[j.country] ?? 'Anywhere'
}

/** "Just now", "5h ago", "Yesterday", "2 days ago". */
export function ago(j: Job, now = Date.now()): { label: string; fresh: boolean } {
  const t = new Date(j.postedAt ?? j.postedOn).getTime()
  const h = Math.max(0, (now - t) / 3_600_000)
  if (h < 1) return { label: 'Just now', fresh: true }
  if (h < 24) return { label: `${Math.floor(h)}h ago`, fresh: true }
  if (h < 48) return { label: 'Yesterday', fresh: false }
  return { label: `${Math.floor(h / 24)} days ago`, fresh: false }
}

export function fitBand(score: number): { tone: 'strong' | 'partial' | 'weak'; word: string } {
  return score >= 70 ? { tone: 'strong', word: 'Strong fit' } : score >= 45 ? { tone: 'partial', word: 'Partial fit' } : { tone: 'weak', word: 'Weak fit' }
}

/**
 * The company's logo where we can find one (the feed's, else the icon of the company's own site), otherwise a lettered tile.
 * A site with no icon of its own gets a tiny placeholder from the icon service, so anything under 32px wide falls back too.
 */
export function Logo({ job, size = 44 }: { job: Pick<Job, 'company' | 'url' | 'logo'>; size?: number }) {
  const srcs = logoSources(job)
  const key = srcs.join(' ')
  // Which source is being tried and whether it gave a real logo. Kept with the sources it belongs to, so a new company starts over.
  const [st, setSt] = useState({ key, i: 0, ok: false })
  const cur = st.key === key ? st : { key, i: 0, ok: false }
  const src = srcs[cur.i]
  // An icon under 32px is a placeholder (unknown sites get a 16px globe): try the next source, else keep the letter.
  const seen = (img: HTMLImageElement) => setSt((s) => {
    const b = s.key === key ? s : { key, i: 0, ok: false }
    return img.naturalWidth >= 32 ? { ...b, ok: true } : { ...b, i: b.i + 1, ok: false }
  })
  const failed = () => setSt((s) => { const b = s.key === key ? s : { key, i: 0, ok: false }; return { ...b, i: b.i + 1, ok: false } })
  const style = { ['--h' as string]: hue(job.company), ['--s' as string]: `${size}px` }
  return (
    <div className={`jl ${cur.ok ? 'img' : ''}`} style={style} aria-hidden="true">
      {!cur.ok && <span>{(job.company.trim()[0] || '?').toUpperCase()}</span>}
      {src && <img key={src} src={src} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" className={cur.ok ? '' : 'probe'}
        // a cached image can finish before React listens for load, so check once it is in the page too
        ref={(img) => { if (img && !cur.ok && img.complete && img.naturalWidth > 0) seen(img) }}
        onLoad={(e) => { if (!cur.ok) seen(e.currentTarget) }}
        onError={failed} />}
    </div>
  )
}

/** Location, work mode, level and years, pay: the same order on every row and on the role page. */
export function FactLine({ job }: { job: Job }) {
  const pay = money(job)
  return (
    <div className="jr-facts">
      <span><Icon name="pin" size={13} /> {shortLocation(job)}</span>
      {job.workMode && <span><Icon name="home" size={13} /> {MODES[job.workMode]}</span>}
      {job.level && <span><Icon name="score" size={13} /> {LEVELS[job.level]}{job.yearsRequired ? ` · ${job.yearsRequired}+ yrs` : ''}</span>}
      {pay ? <span className="pay">{pay}</span> : job.country === 'US' ? <span className="nopay">Pay not listed</span> : null}
    </div>
  )
}

export function FitMeter({ score, wide }: { score: number; wide?: boolean }) {
  const { tone } = fitBand(score)
  return <span className={`fit-meter ${tone} ${wide ? 'wide' : ''}`} aria-hidden="true"><i style={{ width: `${Math.max(4, Math.min(100, score))}%` }} /></span>
}

/** Score, a bar, a word and the skills count: the fit column on each row. */
export function Fit({ job }: { job: Job }) {
  if (!job.match) return null
  const { score, matched, missing } = job.match
  const { tone, word } = fitBand(score)
  const total = matched.length + missing.length
  return (
    <div className={`jr-fit ${tone}`} title="Skills, focus, level, pay and freshness compared with your latest resume">
      <span className="n">{score}<small>%</small></span>
      <FitMeter score={score} />
      <span className="w">{word}</span>
      {total > 0 && <span className="cov">{matched.length} of {total} skills</span>}
    </div>
  )
}

/** One line: skills the person has, then what the role asks for that their resume lacks. */
export function SkillLine({ job }: { job: Job }) {
  if (!job.match) return null
  const have = job.match.matched.slice(0, 3).map(skillLabel)
  const miss = job.match.missing.slice(0, 2).map(skillLabel)
  if (!have.length && !miss.length) return null
  return (
    <div className="jr-skills">
      {have.length > 0 && <span className="h"><Icon name="check" size={12} /> {have.join(', ')}</span>}
      {have.length > 0 && miss.length > 0 && <span className="dot" aria-hidden="true">·</span>}
      {miss.length > 0 && <span className="m">Missing {miss.join(', ')}</span>}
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
