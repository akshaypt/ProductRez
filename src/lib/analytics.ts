// Product analytics (PostHog). One place for every event the app sends, so names stay consistent and nothing personal
// leaks into event properties.
//
// Rules for this file and its callers:
//  - Event names are snake_case "object_action" in the past tense (resume_uploaded, checkout_opened).
//  - Properties describe the action, never the person: no emails, names, resume text, salaries or free text a user typed.
//    The email lives only on the person profile (identify), which is where PostHog expects it.
//  - Pageviews, page leaves, clicks (autocapture), web vitals and exceptions are captured automatically by posthog-js,
//    which is what bounce rate, session length, paths and heatmaps are built on. Custom events cover what a click
//    can't say: outcomes (scored, paid, downloaded), values (score, plan, amount) and failures.
//  - Analytics must never break or slow the app: the SDK loads after the first paint, calls before that are queued, and
//    every call is wrapped so an SDK or network failure is ignored.

import type { PostHog } from 'posthog-js'

/** Where the free resume check was run: the home page, the ATS checker page, or the app's Score page. */
type Surface = 'landing' | 'ats_checker' | 'score'

/** Every custom event and the properties it carries. Adding an event starts here. */
export interface Events {
  // ---- acquisition: the landing page and the free resume check
  landing_cta_clicked: { cta: 'check_resume' | 'sign_in' | 'unlock_matches' | 'writer' | 'job_ticket' | 'pricing' | 'demo'; placement: string }
  resume_uploaded: { surface: Surface; file_type: string; size_kb: number; pages: number | null; autofilled: boolean }
  resume_upload_failed: { surface: Surface; file_type: string; reason: string }
  resume_pick_changed: { surface: Surface; field: 'level' | 'track' | 'company' | 'currency'; value: string; was_autofilled: boolean }
  job_description_toggled: { surface: Surface; open: boolean }
  resume_review_started: { surface: Surface; has_job_description: boolean; level: string | null; track: string | null; company: string | null; currency: string | null }
  resume_scored: { surface: Surface; score: number; level: string | null; track: string | null; company: string | null; market: string | null; has_job_description: boolean; duration_ms: number }
  resume_review_failed: { surface: Surface; reason: string }
  report_viewed: { surface: Surface; score: number; signed_in: boolean; restored: boolean }
  report_cta_clicked: { cta: 'sign_in' | 'continue' | 'jobs' | 'back'; signed_in: boolean }
  report_next_clicked: { target: 'writer' | 'jobs'; score: number; pro: boolean }
  pay_estimate_entered: { field: 'current' | 'expected' }

  // ---- sign-in
  auth_opened: { source: string }
  auth_method_chosen: { method: 'email' | 'google' }
  auth_email_sent: { method: 'code' | 'link' }
  auth_email_failed: { reason: string }
  auth_code_failed: { reason: string }
  signed_up: { method: string }
  signed_in: { method: string }
  signed_out: Record<string, never>
  onboarding_completed: { stage: string; currency: string | null }
  notifications_opened: { unread: number }
  notification_opened: { kind: string }

  // ---- the app
  score_saved_opened: { score: number }
  writer_started: { start: string; template: string }
  writer_template_changed: { from: string; to: string }
  writer_section_added: { section: string }
  writer_option_changed: { option: string; value: string }
  writer_preview_updated: { how: string }
  writer_rewrite_requested: { field: 'bullet' | 'summary'; ok: boolean; duration_ms: number; cached?: boolean }
  writer_rewrite_kept: { field: 'bullet' | 'summary' }
  writer_rewrite_undone: { field: 'bullet' | 'summary' }
  resume_pdf_downloaded: { template: string; paper: string; method: 'compiled' | 'print'; duration_ms: number }
  resume_pdf_failed: { template: string; reason: string }
  jobs_viewed: { count: number; matched: boolean; locked: boolean }
  jobs_filtered: { filter: string; value: string }
  job_opened: { job_id: string; company: string; level: string | null; match: number | null; position: number | null; source: string }
  job_apply_clicked: { job_id: string; company: string; level: string | null; match: number | null; source: string }
  learn_viewed: { resources: number; paths: number }
  learn_path_opened: { path_id: string }
  learn_resource_opened: { resource_id: string; kind: string; source: string }
  learn_resource_completed: { resource_id: string; done: boolean }
  learn_resource_bookmarked: { resource_id: string; bookmarked: boolean }
  learn_filtered: { filter: string; value: string }
  paywall_viewed: { feature: string }
  paywall_cta_clicked: { feature: string; plan: string }
  command_palette_opened: Record<string, never>
  command_palette_used: { command: string }
  setting_changed: { setting: string; value: string }
  saved_resume_deleted: Record<string, never>
  account_deleted: Record<string, never>
  app_install_prompted: { source: string; outcome: string }
  app_installed: Record<string, never>
  app_update_applied: { auto: boolean }

  // ---- money (amounts are in major units: rupees or dollars)
  pricing_viewed: { currency: string; launch_active: boolean; launch_remaining: number; has_plan: boolean; plan: string | null }
  plan_selected: { plan: string; tier: string; amount: number; currency: string; is_extension: boolean; surface: string }
  checkout_opened: { plan: string; amount: number; currency: string; open_ms: number; mode: 'overlay' | 'hosted' }
  checkout_closed: { plan: string; attempted: boolean; seconds_open: number }
  checkout_failed: { plan: string; reason: string }
  payment_confirming: { plan: string }
  payment_succeeded: { plan: string; amount: number | null; currency: string | null; seconds_to_confirm: number | null; is_extension: boolean }
  payment_failed: { plan: string; reason: string }
  payment_delayed: { plan: string }
  payment_success_cta_clicked: { cta: 'writer' | 'plan' }
}

type Name = keyof Events

const TOKEN = import.meta.env.VITE_POSTHOG_PROJECT_TOKEN as string | undefined
const HOST = import.meta.env.VITE_POSTHOG_HOST as string | undefined

// resume pages, PDFs, quoted bullets, rewrite suggestions and anything marked .ph-mask never appear in replays
const MASK = '.ph-mask, .paper, .paper-wrap, .pdf-view, .diff-box, .opt, .story-box'

let ph: PostHog | null = null
let loading: Promise<PostHog | null> | null = null
const queue: ((p: PostHog) => void)[] = []

const isStandalone = () => {
  try { return window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true } catch { return false }
}

/** Starts PostHog once, after the page has painted. Safe to call many times; a no-op without a project token. */
/**
 * Chrome on Android reports every phone as "Android 10; K". The real model and OS version are given only when asked for, through
 * User-Agent Client Hints. Other browsers (Safari, Firefox) do not support this and are simply skipped.
 */
async function deviceHints(): Promise<Record<string, string>> {
  try {
    const ua = (navigator as Navigator & { userAgentData?: { getHighEntropyValues(h: string[]): Promise<{ model?: string; platform?: string; platformVersion?: string }> } }).userAgentData
    if (!ua?.getHighEntropyValues) return {}
    const v = await Promise.race([ua.getHighEntropyValues(['model', 'platformVersion']), new Promise<null>((r) => setTimeout(() => r(null), 500))])
    if (!v) return {}
    const out: Record<string, string> = {}
    if (v.model) out.device_model = v.model
    if (v.platformVersion) out.os_version_full = `${v.platform ?? ''} ${v.platformVersion}`.trim()
    return out
  } catch { return {} }
}

const REPLAY_DELAY_MS = 3000

/** Starts session replay once the page has loaded and gone quiet. Without arguments, PostHog still applies the project's
 *  replay settings (sampling, linked flags, triggers), so this only changes when the recorder loads. */
function startReplayLater(p: Pick<PostHog, 'startSessionRecording'>): void {
  const w = window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number }
  const start = () => setTimeout(() => {
    const go = () => { try { p.startSessionRecording() } catch { /* analytics never breaks the app */ } }
    if (w.requestIdleCallback) w.requestIdleCallback(go, { timeout: 3000 }); else go()
  }, REPLAY_DELAY_MS)
  if (document.readyState === 'complete') start()
  else window.addEventListener('load', start, { once: true })
}

export function startAnalytics(): void {
  if (loading || typeof window === 'undefined') return
  // The demo build (no backend: local runs and the automated tests) never sends anything, so test traffic stays out.
  if (__DEMO__) { loading = Promise.resolve(null); return }
  if (!TOKEN) {
    if (import.meta.env.DEV) console.error('VITE_POSTHOG_PROJECT_TOKEN variable required by PostHog is missing or un-configured, this causes events to be silently missed. This error stops appearing once VITE_POSTHOG_PROJECT_TOKEN is configured')
    loading = Promise.resolve(null)
    return
  }
  loading = new Promise((resolve) => {
    const go = () => Promise.all([import('posthog-js'), deviceHints()]).then(([{ default: posthog }, device]) => {
      posthog.init(TOKEN, {
        api_host: HOST || 'https://us.i.posthog.com',
        ui_host: 'https://us.posthog.com',
        defaults: '2026-08-30',
        person_profiles: 'identified_only',
        capture_exceptions: true,
        // There are no PostHog surveys, so don't download the survey code on every page. Remove this line before creating one.
        disable_surveys: true,
        // resumes and anything personal are masked in session replays; inputs are masked by default
        session_recording: { maskAllInputs: true, maskTextSelector: MASK },
        // The replay recorder is the largest analytics download, so it starts a few seconds after the page has loaded
        // (startReplayLater). Events and page views are sent from the start as before; replays begin a few seconds in.
        disable_session_recording: true,
        loaded: (p) => {
          p.register(device) // before the first page view, so every event carries the phone model
          if (new URLSearchParams(location.search).has('__posthog_debug')) p.debug()
          startReplayLater(p)
        },
      })
      posthog.register({ app_display: isStandalone() ? 'installed_app' : 'browser', app_host: location.hostname })
      ph = posthog
      queue.splice(0).forEach((f) => { try { f(posthog) } catch { /* ignore */ } })
      resolve(posthog)
    }).catch(() => resolve(null))
    const w = window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number }
    if (w.requestIdleCallback) w.requestIdleCallback(go, { timeout: 2000 })
    else setTimeout(go, 300)
  })
}

function withPh(f: (p: PostHog) => void) {
  if (ph) { try { f(ph) } catch { /* analytics never breaks the app */ } return }
  if (queue.length < 200) queue.push(f)
}

/** Sends one product event. Properties are typed per event (see Events). */
export function track<N extends Name>(name: N, ...props: Events[N] extends Record<string, never> ? [] : [Events[N]]): void {
  withPh((p) => p.capture(name, props[0] as Record<string, unknown> | undefined))
}

/** Same as track, but at most once per page load for this key (e.g. "viewed" events that re-render). */
const onceKeys = new Set<string>()
export function trackOnce<N extends Name>(key: string, name: N, ...props: Events[N] extends Record<string, never> ? [] : [Events[N]]): void {
  if (onceKeys.has(key)) return
  onceKeys.add(key)
  track(name, ...props)
}

/** Ties this browser's events to the signed-in account (its stable id). The email is a person property only. */
export function identify(userId: string, person: { email?: string | null; created_at?: string | null }): void {
  withPh((p) => {
    if (p.get_distinct_id() === userId) return
    p.identify(userId, person.email ? { email: person.email } : {}, person.created_at ? { first_signed_up_at: person.created_at } : {})
  })
}

/** Called on sign-out: the next visitor on this device starts as a new anonymous person. */
export function resetAnalytics(): void {
  withPh((p) => p.reset())
}

/** Person properties that describe the account (plan, level), set without an event. */
export function setPerson(props: Record<string, string | number | boolean | null>): void {
  withPh((p) => p.setPersonProperties(props))
}

/** The ids the server needs to attach its own events (payments) to the same person and session. */
export function analyticsIds(): { distinctId: string | null; sessionId: string | null } {
  try { return { distinctId: ph?.get_distinct_id() ?? null, sessionId: ph?.get_session_id() ?? null } } catch { return { distinctId: null, sessionId: null } }
}

/** Reports a handled error (one we caught and showed a message for) so it still shows up in error tracking. */
export function captureError(error: unknown, context: Record<string, string | number | boolean | null> = {}): void {
  withPh((p) => p.captureException(error instanceof Error ? error : new Error(String(error)), context))
}

/** Remembers how a sign-in started, so the signed_in/signed_up event can say which method it was. */
export function noteAuthMethod(method: 'email' | 'google') {
  try { sessionStorage.setItem('pr.auth.method', method); if (method === 'google') localStorage.setItem('pr.auth.method', method) } catch { /* ignore */ }
}
export function takeAuthMethod(): string {
  try {
    const m = sessionStorage.getItem('pr.auth.method') ?? localStorage.getItem('pr.auth.method')
    sessionStorage.removeItem('pr.auth.method'); localStorage.removeItem('pr.auth.method')
    return m ?? 'unknown'
  } catch { return 'unknown' }
}

/** Rough size buckets keep properties low-cardinality and free of anything identifying. */
export const fileTypeOf = (f: File) => (f.name.split('.').pop() ?? '').toLowerCase() || f.type || 'unknown'
