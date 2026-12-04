import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { getApi } from '../lib/api'
import type { Api, AppUser, Entitlement } from '../lib/types'
import { currencyForMarket, store, type Currency } from '../lib/util'
import { stageFor, takeHandoff } from '../lib/g/handoff'
import { anonId } from '../lib/g/collect'
import { identify, resetAnalytics, setPerson, takeAuthMethod, track } from '../lib/analytics'

export interface Prefs {
  /** Chosen by the person, or read from their resume. Null until one of those happens; never guessed. */
  currency: Currency | null
  stage: 'apm' | 'pm' | 'senior' | 'lead' // the same four levels as the score page and the jobs filter
  onboarded: boolean
  theme: 'system' | 'light' | 'dark'
}

interface Ctx {
  api: Api | null
  ready: boolean
  user: AppUser | null
  ent: Entitlement
  refresh: () => Promise<void>
  /** Reads the saved session again and updates the signed-in person: used when a sign-in finished somewhere this tab was not told about. */
  resyncUser: () => Promise<void>
  prefs: Prefs
  setPrefs: (p: Partial<Prefs>) => void
  authOpen: boolean
  openAuth: (reason?: string) => void
  closeAuth: () => void
  authReason: string
  toast: (msg: string, kind?: 'ok' | 'err') => void
  toasts: { id: number; msg: string; kind: 'ok' | 'err' }[]
}

const NONE: Entitlement = { active: false, plan: 'none', expiresAt: null }
const AppCtx = createContext<Ctx>(null as unknown as Ctx)
export const useApp = () => useContext(AppCtx)

export function AppProvider({ children }: { children: ReactNode }) {
  const [api, setApi] = useState<Api | null>(null)
  const [user, setUser] = useState<AppUser | null>(null)
  const [ent, setEnt] = useState<Entitlement>(NONE)
  const [ready, setReady] = useState(false)
  const [authOpen, setAuthOpen] = useState(false)
  const [authReason, setAuthReason] = useState('')
  const [toasts, setToasts] = useState<Ctx['toasts']>([])
  const [prefs, setPrefsState] = useState<Prefs>(() => {
    const { region: _old, ...saved } = store.get<Partial<Prefs> & { region?: string }>('pr.prefs', {})
    const stage = (saved.stage as string) === 'aspiring' ? 'apm' : saved.stage // older saves had 'aspiring'
    return { currency: null, stage: 'pm', onboarded: false, theme: 'dark', ...saved, ...(stage ? { stage } : {}) } as Prefs
  })

  const setPrefs = useCallback((p: Partial<Prefs>) => {
    if (!('onboarded' in p)) {
      const cur = store.get<Partial<Prefs>>('pr.prefs', {})
      for (const k of ['theme', 'currency', 'stage'] as const) if (k in p && p[k] !== cur[k]) track('setting_changed', { setting: k, value: String(p[k]) })
    }
    setPrefsState((cur) => {
      const next = { ...cur, ...p }
      store.set('pr.prefs', next)
      return next
    })
  }, [])

  useEffect(() => {
    const root = document.documentElement
    if (prefs.theme === 'system') root.removeAttribute('data-theme')
    else root.setAttribute('data-theme', prefs.theme)
  }, [prefs.theme])

  // Someone who was scored on the landing page and then signs in has already told us their level, focus and market,
  // and we have their resume. Keep that check against the account (one per account, a new upload replaces it) and, for a
  // first-time user, complete setup and seed the Writer instead of asking again. Returning users keep their settings.
  const applyHandoff = useCallback((a: Api) => {
    // Attach this browser's earlier resume checks to the account that just signed in.
    setTimeout(() => { if (store.get<string | null>('pr.anon', null)) a.collectResume({ anonId: anonId(), link: true }).catch(() => {}) }, 0)
    const h = takeHandoff()
    if (!h) return
    // Deferred: supabase-js can deadlock if you call it from inside its own auth-change callback.
    setTimeout(() => a.saveLatestScan({ fileName: h.fileName, picks: { level: h.level, track: h.track, company: h.company }, report: h.report }).catch(() => {}), 0)
    const saved = store.get<Prefs | null>('pr.prefs', null)
    if (saved?.onboarded) return
    setPrefs({ stage: stageFor(h.level), currency: currencyForMarket(h.market), onboarded: true })
    store.set('pr.target', { level: h.level, track: h.track, company: h.company })
    import('@scoring').then(({ parseResume }) => store.set('pr.writer.import', parseResume(h.text).data)).catch(() => {})
  }, [setPrefs])

  const loadEnt = useCallback(async (a: Api, u: AppUser | null) => {
    const e = u ? await a.getEntitlement().catch(() => NONE) : NONE
    setEnt(e)
    // the plan lives on the person, so every chart can split paying and free accounts
    if (u) setPerson({ plan: e.active ? e.plan : 'free', is_paying: e.active, plan_expires_at: e.expiresAt })
  }, [])

  useEffect(() => {
    let off = () => {}
    let alive = true
    getApi().then(async (a) => {
      if (!alive) return
      setApi(a)
      const u = await a.getUser()
      if (u) applyHandoff(a)
      // already signed in when the page loaded: tie this visit to the account, no sign-in event
      if (u) identify(u.id, { email: u.email, created_at: u.createdAt })
      setUser(u)
      await loadEnt(a, u)
      setReady(true)
      let current = u?.id ?? null
      off = a.onAuthChange(async (nu) => {
        // Supabase repeats the sign-in event when the tab regains focus or the token refreshes. Same person: change nothing,
        // otherwise every page that depends on the user reloads (the Jobs feed flashed its loading state on each tab switch).
        if ((nu?.id ?? null) === current) return
        const was = current
        current = nu?.id ?? null
        if (nu) {
          identify(nu.id, { email: nu.email, created_at: nu.createdAt })
          // an account made in the last few minutes is a sign-up; anything older is a returning sign-in
          const fresh = nu.createdAt ? Date.now() - Date.parse(nu.createdAt) < 10 * 60_000 : false
          track(fresh ? 'signed_up' : 'signed_in', { method: takeAuthMethod() })
        } else if (was) {
          track('signed_out')
          resetAnalytics()
        }
        if (nu) applyHandoff(a)
        setUser(nu)
        await loadEnt(a, nu)
      })
    })
    return () => {
      alive = false
      off()
    }
  }, [loadEnt, applyHandoff])

  const refresh = useCallback(async () => {
    if (api) await loadEnt(api, await api.getUser())
  }, [api, loadEnt])

  const resyncUser = useCallback(async () => {
    if (!api) return
    const u = await api.getUser()
    setUser(u)
    await loadEnt(api, u)
  }, [api, loadEnt])

  const toast = useCallback((msg: string, kind: 'ok' | 'err' = 'ok') => {
    const id = Date.now() + Math.random()
    setToasts((t) => [...t, { id, msg, kind }])
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4200)
  }, [])

  const value = useMemo<Ctx>(
    () => ({
      api,
      ready,
      user,
      ent,
      refresh,
      resyncUser,
      prefs,
      setPrefs,
      authOpen,
      authReason,
      openAuth: (reason = '') => {
        track('auth_opened', { source: `app_${window.location.pathname.split('/')[1] || 'home'}` })
        setAuthReason(reason)
        setAuthOpen(true)
      },
      closeAuth: () => setAuthOpen(false),
      toast,
      toasts,
    }),
    [api, ready, user, ent, refresh, resyncUser, prefs, setPrefs, authOpen, authReason, toast, toasts],
  )
  return <AppCtx.Provider value={value}>{children}</AppCtx.Provider>
}
