import { useCallback, useEffect, useState } from 'react'

// Roles the person has clicked Apply on, kept on this device per account, so the list can mark them "Viewed". Roles only live 72 hours,
// so entries older than two weeks are dropped.
const KEEP_MS = 14 * 24 * 3600 * 1000
const key = (uid: string) => `pr.jobs.viewed.${uid}`
const listeners = new Set<() => void>()

function read(uid: string): Record<string, number> {
  try {
    const raw = JSON.parse(localStorage.getItem(key(uid)) || '{}') as Record<string, number>
    const now = Date.now()
    return Object.fromEntries(Object.entries(raw).filter(([, t]) => now - t < KEEP_MS))
  } catch {
    return {}
  }
}

export function markViewed(uid: string | undefined, id: string) {
  if (!uid) return
  const map = read(uid)
  map[id] = Date.now()
  try { localStorage.setItem(key(uid), JSON.stringify(map)) } catch { /* private mode: the mark just lasts this visit */ }
  mem.set(uid, map)
  listeners.forEach((l) => l())
}

const mem = new Map<string, Record<string, number>>()

/** Which roles this person has clicked Apply on. `mark` records a click. Updates every card and page that shows a role. */
export function useViewed(uid: string | undefined) {
  const [, tick] = useState(0)
  useEffect(() => {
    const l = () => tick((n) => n + 1)
    listeners.add(l)
    return () => { listeners.delete(l) }
  }, [])
  const map = uid ? (mem.get(uid) ?? (mem.set(uid, read(uid)), mem.get(uid)!)) : {}
  const isViewed = useCallback((id: string) => !!map[id], [map])
  const mark = useCallback((id: string) => markViewed(uid, id), [uid])
  return { isViewed, mark }
}
