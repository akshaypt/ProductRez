import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Bell, Briefcase, CheckCircle, Clock, Gauge, Sparkle } from '@phosphor-icons/react'
import { useApp } from '../state/app'
import { formatDate, store } from '../lib/util'
import { track } from '../lib/analytics'

// Notifications are built from the account's real state (score, plan, matched jobs). Nothing here is made up,
// and an item only appears when there is something to act on.

type Kind = 'welcome' | 'score' | 'jobs' | 'plan' | 'rescore'
interface Note { id: string; kind: Kind; title: string; body: string; at: string; to: string }

const READ_KEY = 'pr.notif.read'
const DAY = 86_400_000
const readIds = (): string[] => { try { return JSON.parse(localStorage.getItem(READ_KEY) || '[]') } catch { return [] } }
const saveIds = (ids: string[]) => { try { localStorage.setItem(READ_KEY, JSON.stringify(ids.slice(-100))) } catch { /* private mode */ } }

function ago(iso: string) {
  const d = Date.now() - new Date(iso).getTime()
  if (d < 3_600_000) return `${Math.max(1, Math.round(d / 60_000))}m`
  if (d < DAY) return `${Math.round(d / 3_600_000)}h`
  if (d < 7 * DAY) return `${Math.round(d / DAY)}d`
  return formatDate(iso)
}

function useNotes() {
  const { api, user, ent, ready, shown } = useApp()
  // The last list seen on this device, so the bell's count is right from the first frame of a refresh.
  const [notes, setNotes] = useState<Note[]>(() => {
    const c = store.get<{ u: string; notes: Note[] } | null>(NOTES, null)
    return c && c.u === shown?.user?.id ? c.notes : []
  })
  const [tick, setTick] = useState(0)
  // A new score changes what is worth saying, so rebuild the list when one is saved.
  useEffect(() => { const on = () => setTick((t) => t + 1); window.addEventListener('pr:scan-saved', on); return () => window.removeEventListener('pr:scan-saved', on) }, [])
  useEffect(() => {
    if (!api || !user) { if (ready) setNotes([]); return }
    let live = true
    ;(async () => {
      const out: Note[] = []
      const now = Date.now()
      const joined = user.createdAt ?? null
      const scan = await api.getLatestScan().catch(() => null)
      if (scan) {
        out.push({ id: `score:${scan.updatedAt}`, kind: 'score', title: `Your resume scored ${Math.round(scan.report.overall)}`, body: 'See the fixes that would raise it.', at: scan.updatedAt, to: '/score' })
        const age = now - new Date(scan.updatedAt).getTime()
        if (age > 30 * DAY) out.push({ id: `rescore:${scan.updatedAt}`, kind: 'rescore', title: 'Time for a fresh score', body: 'Your last check is over a month old.', at: new Date(new Date(scan.updatedAt).getTime() + 30 * DAY).toISOString(), to: '/score' })
      }
      if (ent.active && ent.expiresAt) {
        const left = new Date(ent.expiresAt).getTime() - now
        if (left > 0 && left < 14 * DAY) out.push({ id: `plan:${ent.expiresAt}`, kind: 'plan', title: `Pro ends ${formatDate(ent.expiresAt)}`, body: 'Extend to keep the Builder and Jobs.', at: new Date(new Date(ent.expiresAt).getTime() - 14 * DAY).toISOString(), to: '/pricing' })
      }
      try {
        if (ent.active) {
          const jobs = await api.listJobs()
          const week = jobs.filter((j) => now - new Date(j.postedAt ?? j.postedOn).getTime() < 7 * DAY)
          const newest = week.map((j) => j.postedAt ?? j.postedOn).sort().pop()
          if (week.length && newest) out.push({ id: `jobs:${newest.slice(0, 10)}:${week.length}`, kind: 'jobs', title: `${week.length} new PM role${week.length > 1 ? 's' : ''} this week`, body: 'Fresh early access openings for you.', at: newest, to: '/jobs' })
        } else if (scan) {
          const m = await api.peekMatches()
          if (m.length) out.push({ id: `match:${scan.updatedAt}`, kind: 'jobs', title: `${m.length} role${m.length > 1 ? 's' : ''} match your resume`, body: 'Upgrade to see who is hiring.', at: scan.updatedAt, to: '/jobs' })
        }
      } catch { /* jobs are optional here */ }
      if (joined) out.push({ id: 'welcome', kind: 'welcome', title: 'Welcome to ProductRez', body: scan ? 'Your account is ready.' : 'Start with a free resume score.', at: joined, to: '/score' })
      out.sort((a, b) => b.at.localeCompare(a.at))
      if (live) { setNotes(out); store.set(NOTES, { u: user.id, notes: out }) }
    })()
    return () => { live = false }
  }, [api, user, ready, ent.active, ent.expiresAt, tick])
  return notes
}

const NOTES = 'pr.notes'
const ICON: Record<Kind, typeof Bell> = { welcome: Sparkle, score: Gauge, jobs: Briefcase, plan: Clock, rescore: Gauge }

export function Notifications({ className = '' }: { className?: string }) {
  const notes = useNotes()
  const nav = useNavigate()
  const [open, setOpen] = useState(false)
  const [read, setRead] = useState<string[]>(readIds)
  const box = useRef<HTMLDivElement>(null)
  const unread = notes.filter((n) => !read.includes(n.id)).length

  useEffect(() => {
    if (!open) return
    const off = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false) }
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', off); document.addEventListener('keydown', esc)
    return () => { document.removeEventListener('mousedown', off); document.removeEventListener('keydown', esc) }
  }, [open])

  const markAll = () => { const ids = [...new Set([...read, ...notes.map((n) => n.id)])]; setRead(ids); saveIds(ids) }
  const go = (n: Note) => { const ids = [...new Set([...read, n.id])]; setRead(ids); saveIds(ids); setOpen(false); track('notification_opened', { kind: n.kind }); nav(n.to) }

  return (
    <div className={'nt ' + className} ref={box}>
      <button type="button" className={'nt-btn' + (open ? ' on' : '')} aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'} aria-expanded={open} aria-haspopup="dialog"
        onClick={() => { setOpen((o) => !o); if (!open) track('notifications_opened', { unread }) }}>
        <Bell size={22} weight={open ? 'fill' : 'regular'} aria-hidden="true" />
        {unread > 0 && <span className="nt-dot" aria-hidden="true">{unread > 9 ? '9+' : unread}</span>}
      </button>
      {open && (
        <div className="nt-pop" role="dialog" aria-label="Notifications">
          <div className="nt-head"><b>Notifications</b>{unread > 0 && <button type="button" className="nt-all" onClick={markAll}>Mark all read</button>}</div>
          {notes.length === 0 ? (
            <div className="nt-empty"><CheckCircle size={28} aria-hidden="true" /><span>You're all caught up</span></div>
          ) : (
            <ul className="nt-list">
              {notes.map((n) => {
                const I = ICON[n.kind]
                const isNew = !read.includes(n.id)
                return (
                  <li key={n.id}>
                    <button type="button" className={'nt-item k-' + n.kind + (isNew ? ' new' : '')} onClick={() => go(n)}>
                      <span className="nt-ic"><I size={18} weight="fill" aria-hidden="true" /></span>
                      <span className="nt-txt"><b>{n.title}</b><span>{n.body}</span></span>
                      <span className="nt-at">{ago(n.at)}</span>
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  )
}
