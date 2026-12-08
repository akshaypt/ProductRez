import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { getApi } from '../lib/api'
import type { AccountSetup, Api, AppUser, Entitlement } from '../lib/types'
import { authInUrl, currencyForMarket, hasStoredSession, store, type Currency } from '../lib/util'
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
  /**
   * Who to draw in the app's frame (header, sidebar, plan badges) before the account has finished loading: the person and plan
   * remembered from their last visit, so a refresh opens on the right header instead of "Sign in", then "Upgrade", then "PRO".
   * Null only while a saved session exists and nothing is remembered: draw a neutral placeholder then. Pages still wait on `ready`.
   */
  shown: { user: AppUser | null; ent: Entitlement } | null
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
  /** True only for a new account that has not been through setup and gave us nothing to set it up from. */
  needsOnboarding: boolean
  /** Finish setup: saved on the account so it is never asked again, on any device. */
  finishOnboarding: (s: Omit<AccountSetup, 'onboarded'>) => void
}

// An account older than this predates per-account setup (or set up on another device before it existed): treat it as done.
const NEW_ACCOUNT_MS = 24 * 60 * 60_000

// Read before Supabase clears the address: a page opened with a sign-in in it (back from Google or an email link) is a fresh
// sign-in even though the session already exists by the time the app asks for the user.
const ARRIVED_SIGNING_IN = typeof window !== 'undefined' && authInUrl()

/** signed_up for an account made in the last few minutes, signed_in for anything older. */
function trackSignIn(u: AppUser) {
  const fresh = u.createdAt ? Date.now() - Date.parse(u.createdAt) < 10 * 60_000 : false
  track(fresh ? 'signed_up' : 'signed_in', { method: takeAuthMethod() })
}

const NONE: Entitlement = { active: false, plan: 'none', expiresAt: null }
const SNAP = 'pr.snap'
type Snap = { user: AppUser; ent: Entitlement }
const readSnap = (): Snap | null => {
  if (!hasStoredSession()) return null
  const s = store.get<Snap | null>(SNAP, null)
  return s?.user?.id ? s : null
}
const AppCtx = createContext<Ctx>(null as unknown as Ctx)
export const useApp = () => useContext(AppCtx)

const noop = () => {}
const VISITOR: Ctx = {
  api: null, ready: true, user: null, ent: NONE, shown: { user: null, ent: NONE },
  refresh: async () => {}, resyncUser: async () => {},
  prefs: { currency: null, stage: 'pm', onboarded: false, theme: 'system' }, setPrefs: noop,
  authOpen: false, openAuth: noop, closeAuth: noop, authReason: '',
  toast: noop, toasts: [], needsOnboarding: false, finishOnboarding: noop,
}
/** For pages rendered at build time (src/seo/static.tsx): a visitor who hasn't signed in, with nothing loaded. */
export function VisitorProvider({ children }: { children: ReactNode }) {
  return <AppCtx.Provider value={VISITOR}>{children}</AppCtx.Provider>
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [api, setApi] = useState<Api | null>(null)
  const [user, setUser] = useState<AppUser | null>(null)
  const [ent, setEnt] = useState<Entitlement>(NONE)
  const [ready, setReady] = useState(false)
  const [snap] = useState(readSnap)
  const [authOpen, setAuthOpen] = useState(false)
  const [authReason, setAuthReason] = useState('')
  const [toasts, setToasts] = useState<Ctx['toasts']>([])
  const [needsOnboarding, setNeedsOnboarding] = useState(false)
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
  // and we have their resume. Keep that check against the account (one per account, a new upload replaces it) and seed the
  // Writer. Returns what setup can be completed from it, if anything.
  const applyHandoff = useCallback((a: Api): Omit<AccountSetup, 'onboarded'> | null => {
    // Attach this browser's earlier resume checks to the account that just signed in.
    setTimeout(() => { if (store.get<string | null>('pr.anon', null)) a.collectResume({ anonId: anonId(), link: true }).catch(() => {}) }, 0)
    const h = takeHandoff()
    if (!h) return null
    // Deferred: supabase-js can deadlock if you call it from inside its own auth-change callback.
    setTimeout(() => a.saveLatestScan({ fileName: h.fileName, picks: { level: h.level, track: h.track, company: h.company }, report: h.report }).catch(() => {}), 0)
    store.set('pr.target', { level: h.level, track: h.track, company: h.company })
    import('@scoring').then(({ parseResume }) => store.set('pr.writer.import', parseResume(h.text).data)).catch(() => {})
    return { stage: stageFor(h.level), currency: currencyForMarket(h.market) }
  }, [])

  // Onboarding is asked once per person: never after a resume check (we already know the answers), never for an account
  // that has done it on any device, never for an account that existed before this rule. Everyone else sees it once.
  const reconcileSetup = useCallback((a: Api, u: AppUser | null, fromResume: Omit<AccountSetup, 'onboarded'> | null) => {
    if (!u) { setNeedsOnboarding(false); return }
    const save = (x: Omit<AccountSetup, 'onboarded'>) => setTimeout(() => a.saveSetup({ onboarded: true, ...x }).catch(() => {}), 0)
    if (u.setup?.onboarded) {
      // done before, maybe elsewhere: bring this device in line, unless a fresh resume check just told us more
      const x = fromResume ?? { stage: u.setup.stage, currency: u.setup.currency }
      setPrefs({ ...(x.stage ? { stage: x.stage } : {}), ...(x.currency ? { currency: x.currency } : {}), onboarded: true })
      if (fromResume) save(fromResume)
      setNeedsOnboarding(false)
      return
    }
    if (fromResume) {
      setPrefs({ stage: fromResume.stage!, currency: fromResume.currency ?? null, onboarded: true })
      save(fromResume)
      setNeedsOnboarding(false)
      return
    }
    const old = u.createdAt ? Date.now() - Date.parse(u.createdAt) > NEW_ACCOUNT_MS : false
    const doneHere = store.get<string[]>('pr.onboarded', []).includes(u.id)
    if (old || doneHere) {
      const cur = store.get<Partial<Prefs>>('pr.prefs', {})
      save({ stage: cur.stage, currency: cur.currency ?? null })
      setNeedsOnboarding(false)
      return
    }
    setNeedsOnboarding(true)
  }, [setPrefs])

  const finishOnboarding = useCallback((x: Omit<AccountSetup, 'onboarded'>) => {
    setPrefs({ ...(x.stage ? { stage: x.stage } : {}), ...(x.currency ? { currency: x.currency } : {}), onboarded: true })
    setNeedsOnboarding(false)
    if (user) store.set('pr.onboarded', [...store.get<string[]>('pr.onboarded', []).filter((i) => i !== user.id), user.id])
    api?.saveSetup({ onboarded: true, ...x }).catch(() => {})
  }, [api, user, setPrefs])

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
      reconcileSetup(a, u, u ? applyHandoff(a) : null)
      // tie this visit to the account; it is a sign-in only when the page opened with one in the address
      if (u) {
        identify(u.id, { email: u.email, created_at: u.createdAt })
        if (ARRIVED_SIGNING_IN) trackSignIn(u)
      }
      // the person and their plan arrive together, so nothing draws a signed-in free account on the way to Pro
      await loadEnt(a, u)
      setUser(u)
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
          trackSignIn(nu)
        } else if (was) {
          track('signed_out')
          resetAnalytics()
        }
        reconcileSetup(a, nu, nu ? applyHandoff(a) : null)
        await loadEnt(a, nu)
        setUser(nu)
      })
    })
    return () => {
      alive = false
      off()
    }
  }, [loadEnt, applyHandoff, reconcileSetup])

  const refresh = useCallback(async () => {
    if (api) await loadEnt(api, await api.getUser())
  }, [api, loadEnt])

  const resyncUser = useCallback(async () => {
    if (!api) return
    const u = await api.getUser()
    await loadEnt(api, u)
    setUser(u)
  }, [api, loadEnt])

  // Remember who is signed in and on which plan, for the next refresh's first frame.
  useEffect(() => {
    if (!ready) return
    if (user) store.set(SNAP, { user, ent })
    else { try { localStorage.removeItem(SNAP) } catch { /* blocked */ } }
  }, [ready, user, ent])
  const shown = useMemo(() => (ready ? { user, ent } : snap ? snap : hasStoredSession() ? null : { user: null, ent: NONE }), [ready, user, ent, snap])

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
      shown,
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
      needsOnboarding,
      finishOnboarding,
    }),
    [api, ready, user, ent, shown, refresh, resyncUser, prefs, setPrefs, authOpen, authReason, toast, toasts, needsOnboarding, finishOnboarding],
  )
  return <AppCtx.Provider value={value}>{children}</AppCtx.Provider>
}
