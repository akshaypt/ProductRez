import type { ResumeData } from '@scoring'

/**
 * Blanks the AI rewrite (and the offline scaffolds) leave for numbers only the person knows: [X%], [N users], [$X],
 * [metric], [timeframe]… Text in square brackets of up to 30 characters counts, so real bracketed names are rare misses.
 */
export const PLACEHOLDER = /\[[^\]\n]{1,30}\]/g
export const hasPlaceholder = (s: string) => /\[[^\]\n]{1,30}\]/.test(s)

/** Splits text into plain runs and placeholders, for highlighting. */
export const splitPlaceholders = (s: string) => s.split(/(\[[^\]\n]{1,30}\])/g)

/**
 * The impact meter scores a bullet as it will read once its blanks hold real numbers, so an AI rewrite with
 * [X%] shows its real strength. Compiling stays blocked until the blanks are filled.
 */
export function fillForScore(s: string): string {
  return s.replace(PLACEHOLDER, (m) => {
    const t = m.slice(1, -1).trim()
    if (/%/.test(t)) return '12%'
    if (/^[$₹€£]/.test(t)) return '$10k'
    const unit = t.match(/^[A-Z]\s+([a-z][a-z /-]*)$/)
    if (unit) return `5 ${unit[1]}`
    return '5'
  })
}

/** Every place in the resume that still has a placeholder, by section, for the compile check. */
export function placeholderSpots(d: ResumeData): string[] {
  const out: string[] = []
  if (Object.values(d.basics ?? {}).some((v) => typeof v === 'string' && hasPlaceholder(v)) || hasPlaceholder(d.summary ?? '')) out.push('summary')
  if (d.experience.some((x) => x.bullets.some(hasPlaceholder) || hasPlaceholder(`${x.title} ${x.company}`))) out.push('experience')
  if (d.projects.some((p) => p.bullets.some(hasPlaceholder))) out.push('projects')
  if (d.education.some((e) => hasPlaceholder(`${e.school} ${e.degree} ${e.details}`))) out.push('education')
  if (d.skills.some((s) => hasPlaceholder(s.items))) out.push('skills')
  for (const e of d.extras) if (e.items.some(hasPlaceholder)) out.push((e.title || 'other sections').toLowerCase())
  return out
}
