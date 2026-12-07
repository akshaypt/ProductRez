import type { ResumeData } from '@scoring'
import type { SummaryContext } from './types'

const yearOf = (s: string, now: number): number | null => {
  if (!s.trim() || /present|current|now|today/i.test(s)) return now
  const m = s.match(/(19|20)\d{2}/)
  return m ? +m[0] : null
}

/**
 * Facts the summary rewrite may use, all from the resume itself. Years are worked out here from the role dates (earliest start
 * to latest end) so the model never guesses them.
 */
export function summaryContext(d: ResumeData, now = new Date().getFullYear()): SummaryContext {
  const starts = d.experience.map((x) => (x.start.trim() ? yearOf(x.start, now) : null)).filter((y): y is number => y !== null)
  const ends = d.experience.map((x) => yearOf(x.end, now)).filter((y): y is number => y !== null)
  const span = starts.length && ends.length ? Math.max(...ends) - Math.min(...starts) : 0
  const roles = d.experience
    .filter((x) => x.title.trim() || x.company.trim())
    .slice(0, 5)
    .map((x) => `${[x.title.trim(), x.company.trim()].filter(Boolean).join(', ')}${x.start || x.end ? ` (${x.start.trim() || '?'} – ${x.end.trim() || 'Present'})` : ''}`)
  // Proof points: the bullets that carry a real number, most recent roles first.
  const highlights = d.experience.flatMap((x) => x.bullets).concat(d.projects.flatMap((p) => p.bullets))
    .filter((b) => /\d/.test(b) && !/\[[^\]\n]{1,30}\]/.test(b))
    .slice(0, 4)
  const skills = d.skills.map((s) => s.items).filter(Boolean).join('; ').slice(0, 300)
  return { headline: (d.basics.headline ?? '').trim(), years: span >= 1 ? span : null, roles, highlights, skills }
}
