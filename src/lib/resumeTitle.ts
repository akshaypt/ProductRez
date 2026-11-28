import type { ResumeData } from '@scoring'

/** Names the app used to give new resumes. They say nothing, so they are shown as the person's own name instead. */
const GENERIC = new Set(['', 'My PM resume', 'My resume', 'Imported from score', 'Sample PM resume', 'New resume', 'Untitled resume'])

export const autoTitle = (d: ResumeData): string => (d.basics.name.trim() ? `${d.basics.name.trim()} – Resume` : 'Untitled resume')

/** The name shown for a resume: what the person typed, or "Your Name – Resume" until they do. */
export function displayTitle(r: { title: string; data: ResumeData }): string {
  const t = (r.title ?? '').trim()
  const copy = /\s\(copy\)$/.test(t)
  const base = copy ? t.replace(/\s\(copy\)$/, '') : t
  return GENERIC.has(base) ? autoTitle(r.data) + (copy ? ' (copy)' : '') : t
}

export function timeAgo(iso: string, now = Date.now()): string {
  const s = Math.max(0, (now - new Date(iso).getTime()) / 1000)
  if (s < 60) return 'just now'
  if (s < 3600) return `${Math.floor(s / 60)} min ago`
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`
  if (s < 86400 * 30) return `${Math.floor(s / 86400)} d ago`
  return new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
}
