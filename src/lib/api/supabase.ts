import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import type { ResumeData, ScoreInput, ScoreReport } from '@scoring'
import { SUPABASE_ANON_KEY, SUPABASE_URL } from '../env'
import type { PricingFeed } from '../pricing'
import { ApiError, type Api, type AccountSetup, type AppUser, type BuildOpts, type Entitlement, type Job, type LatestScan, type PlanId, type Progress, type StoredResume } from '../types'

/** The colour mode the page is showing, so the checkout opens in the same one. */
const pageTheme = (): 'light' | 'dark' => {
  const t = document.documentElement.getAttribute('data-theme')
  if (t === 'light' || t === 'dark') return t
  return window.matchMedia?.('(prefers-color-scheme: light)').matches ? 'light' : 'dark'
}

export function createSupabaseApi(): Api {
  const sb: SupabaseClient = createClient(SUPABASE_URL!, SUPABASE_ANON_KEY!, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } })
  const toUser = (u: { id: string; email?: string | null; created_at?: string; user_metadata?: { setup?: AccountSetup } } | null | undefined): AppUser | null =>
    (u ? { id: u.id, email: u.email ?? '', createdAt: u.created_at, setup: u.user_metadata?.setup } : null)

  // The signed-in id from the session this browser already holds (refreshed by the client when it expires). getUser() would ask
  // the auth server on every call, doubling each save; the database's row-level security checks the token on every write anyway.
  async function uid(): Promise<string> {
    const { data } = await sb.auth.getSession()
    const id = data.session?.user?.id
    if (!id) throw new ApiError('unauthenticated')
    return id
  }

  async function invoke<T>(name: string, body: unknown): Promise<T> {
    const { data, error } = await sb.functions.invoke(name, { body: body as Record<string, unknown> })
    if (error) {
      let payload: { error?: string; message?: string } = {}
      try {
        payload = await (error as { context?: Response }).context?.json()
      } catch {
        /* ignore */
      }
      const code = payload.error
      if (code === 'not_a_resume') throw new ApiError('unknown', payload.message ?? 'That does not look like a resume.')
      // Bullet coach: plain messages for the person, not error codes
      if (code === 'daily_limit') throw new ApiError('unknown', payload.message ?? 'You’ve used today’s AI rewrites. Try again tomorrow.')
      if (code === 'ai_busy' || code === 'ai_error' || code === 'ai_parse') throw new ApiError('unknown', 'The AI coach couldn’t answer just now. Try again in a moment.')
      if (code === 'ai_refused') throw new ApiError('unknown', 'The AI coach couldn’t rewrite this bullet. Try rephrasing it.')
      if (code === 'bullet_too_short') throw new ApiError('unknown', 'Write a rough bullet first, then rewrite it.')
      if (code === 'summary_empty') throw new ApiError('unknown', 'Add a role or a rough summary first, then rewrite it.')
      if (code === 'free_score_used' || code === 'paywall' || code === 'ai_not_configured' || code === 'payments_not_configured' || code === 'unauthenticated'
        || code === 'geo_required' || code === 'price_changed' || code === 'already_lifetime') throw new ApiError(code)
      throw new ApiError('unknown', code ?? error.message)
    }
    return data as T
  }

  const rowToJob = (r: Record<string, unknown>): Job => ({
    id: String(r.id),
    title: String(r.title),
    company: String(r.company),
    location: String(r.location ?? ''),
    country: r.country as Job['country'],
    workMode: (r.work_mode as Job['workMode']) ?? null,
    level: (r.level as Job['level']) ?? null,
    url: String(r.url),
    postedOn: String(r.posted_on ?? String(r.posted_at ?? '').slice(0, 10)),
    postedAt: r.posted_at ? String(r.posted_at) : undefined,
    track: (r.track as string) ?? null,
    market: (r.market as Job['market']) ?? null,
    skills: (r.skills as string[]) ?? [],
    yearsRequired: r.years_required != null ? Number(r.years_required) : null,
    logo: (r.logo_url as string) ?? null,
    salary: r.salary_min != null && r.salary_max != null && r.salary_currency ? { min: Number(r.salary_min), max: Number(r.salary_max), currency: r.salary_currency as 'INR' | 'USD' } : null,
    match: r.score != null ? { score: Number(r.score), matched: (r.matched as string[]) ?? [], missing: (r.missing as string[]) ?? [] } : null,
    locked: r.locked === true,
  })

  /** Scans saved before matching existed have no profile. Build it from the stored report the first time it is needed. */
  async function ensureProfile() {
    const { data } = await sb.from('latest_scan').select('profile, report').maybeSingle()
    if (!data || data.profile || !data.report) return
    const { profileFromReport } = await import('@ats')
    await sb.from('latest_scan').update({ profile: profileFromReport(data.report as LatestScan['report']) }).eq('user_id', await uid())
  }
  async function matched(limit: number): Promise<Job[] | null> {
    await ensureProfile().catch(() => {})
    const { data, error } = await sb.rpc('get_matched_jobs', { p_limit: limit })
    return error ? null : (data ?? []).map(rowToJob)
  }

  return {
    mode: 'supabase',
    async getUser() {
      const { data } = await sb.auth.getSession()
      return toUser(data.session?.user)
    },
    async saveSetup(setup) {
      await sb.auth.updateUser({ data: { setup } })
    },
    onAuthChange(cb) {
      const { data } = sb.auth.onAuthStateChange((_e, session) => cb(toUser(session?.user)))
      return () => data.subscription.unsubscribe()
    },
    async sendCode(email) {
      const { error } = await sb.auth.signInWithOtp({ email, options: { shouldCreateUser: true, emailRedirectTo: window.location.origin } })
      if (error) throw new ApiError('unknown', error.message) // the sign-in sheets turn this into plain words (useEmailSignIn)
    },
    async verifyCode(email, code) {
      const { error } = await sb.auth.verifyOtp({ email, token: code, type: 'email' })
      if (error) throw new ApiError('unknown', error.message)
    },
    async signInWithGoogle() {
      const { error } = await sb.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: window.location.origin + '/score' } })
      if (error) throw new ApiError('unknown', error.message)
    },
    async signOut() {
      await sb.auth.signOut()
    },
    async deleteAccount() {
      await invoke('delete-account', {})
      await sb.auth.signOut()
    },
    async getEntitlement(): Promise<Entitlement> {
      const { data } = await sb.from('entitlements').select('plan,lifetime,expires_at,updated_at').maybeSingle()
      if (!data) return { active: false, plan: 'none', expiresAt: null }
      const active = data.lifetime || (!!data.expires_at && new Date(data.expires_at) > new Date())
      return { active, plan: active ? (data.plan as PlanId) : 'none', expiresAt: data.expires_at, activatedAt: (data.updated_at as string | null) ?? null }
    },
    async getLastPayment() {
      const { data } = await sb.from('payments').select('plan,amount_paise,currency,status,created_at').eq('status', 'paid').order('created_at', { ascending: false }).limit(1).maybeSingle()
      return data ? { plan: data.plan as string, amountPaise: Number(data.amount_paise), currency: String(data.currency ?? 'INR'), paidAt: data.created_at as string } : null
    },
    async getSavedScore() {
      const { data } = await sb.from('score_usage').select('report').order('created_at', { ascending: false }).limit(1).maybeSingle()
      return (data?.report as ScoreReport) ?? null
    },
    async getLatestScan() {
      const { data } = await sb.from('latest_scan').select('file_name,picks,report,updated_at').maybeSingle()
      return data ? { fileName: data.file_name as string, picks: data.picks as LatestScan['picks'], report: data.report as LatestScan['report'], updatedAt: data.updated_at as string } : null
    },
    async saveLatestScan(s) {
      const user_id = await uid()
      const { profileFromReport } = await import('@ats')
      const { error } = await sb.from('latest_scan').upsert({ user_id, file_name: s.fileName, picks: s.picks, report: s.report, profile: profileFromReport(s.report), updated_at: new Date().toISOString() })
      if (error) throw new ApiError('unknown')
    },
    async getPay() {
      const { data } = await sb.from('user_pay').select('currency,current_amount,expected_amount').maybeSingle()
      return data ? { currency: data.currency as 'INR' | 'USD', current: data.current_amount === null ? null : Number(data.current_amount), expected: data.expected_amount === null ? null : Number(data.expected_amount) } : null
    },
    async savePay(p) {
      const ok = (n: number | null) => n === null || (Number.isFinite(n) && n > 0 && n <= 10000)
      if (!ok(p.current) || !ok(p.expected)) throw new ApiError('unknown', 'Enter an amount between 0 and 10,000.')
      const { error } = await sb.from('user_pay').upsert({ user_id: await uid(), currency: p.currency, current_amount: p.current, expected_amount: p.expected, updated_at: new Date().toISOString() })
      if (error) throw new ApiError('unknown')
    },
    async collectResume(payload) {
      await invoke('collect-resume', payload)
    },
    async deleteLatestScan() {
      const { error } = await sb.from('latest_scan').delete().eq('user_id', await uid())
      if (error) throw new ApiError('unknown')
    },
    async scoreResume(input: ScoreInput) {
      const res = await invoke<{ report: ScoreReport }>('score-resume', input)
      return res.report
    },
    async jobCounts() {
      const { data } = await sb.rpc('job_counts')
      const out = { US: 0, IN: 0, total: 0 }
      for (const r of (data ?? []) as { country: string; total: number }[]) {
        const n = Number(r.total)
        if (r.country === 'US') out.US = n
        if (r.country === 'IN') out.IN = n
        out.total += n
      }
      return out
    },
    async listJobs() {
      const ranked = await matched(300)
      if (ranked) return ranked.filter((j) => !j.locked)
      const { data, error } = await sb.from('jobs').select('*').order('posted_at', { ascending: false, nullsFirst: false }).limit(600)
      if (error) throw new ApiError('paywall')
      return (data ?? []).map(rowToJob)
    },
    async jobDescription(id) {
      const { data, error } = await sb.rpc('get_job_description', { p_id: id })
      if (error) throw new ApiError('paywall')
      return (data as string | null) ?? null
    },
    async peekMatches() {
      return ((await matched(3)) ?? []).filter((j) => j.locked && j.match)
    },
    async listResources() {
      const [r, p] = await Promise.all([sb.from('resources').select('*').order('position'), sb.from('learning_paths').select('*').order('position')])
      if (r.error) throw new ApiError('paywall')
      return {
        resources: (r.data ?? []).map((x) => ({ id: x.id, title: x.title, url: x.url, source: x.source, kind: x.kind, topics: x.topics, level: x.level, minutes: x.minutes, why: x.why })),
        paths: p.data ?? [],
      }
    },
    async getProgress() {
      const { data } = await sb.from('resource_progress').select('resource_id,done,bookmarked')
      const out: Progress = {}
      for (const r of data ?? []) out[r.resource_id] = { done: r.done, bookmarked: r.bookmarked }
      return out
    },
    async setProgress(resourceId, patch) {
      const user_id = await uid()
      const { data } = await sb.from('resource_progress').select('done,bookmarked').eq('resource_id', resourceId).maybeSingle()
      await sb.from('resource_progress').upsert({ user_id, resource_id: resourceId, done: data?.done ?? false, bookmarked: data?.bookmarked ?? false, ...patch, updated_at: new Date().toISOString() })
    },
    async listResumes(): Promise<StoredResume[]> {
      const { data } = await sb.from('resumes').select('*').order('updated_at', { ascending: false })
      return (data ?? []).map((r) => ({ id: r.id, title: r.title, template: r.template, options: r.options as BuildOpts, data: r.data as ResumeData, updatedAt: r.updated_at }))
    },
    async saveResume(r) {
      const user_id = await uid()
      const { error } = await sb.from('resumes').upsert({ id: r.id, user_id, title: r.title, template: r.template, options: r.options, data: r.data, updated_at: new Date().toISOString() })
      if (error) throw new ApiError('paywall')
    },
    async deleteResume(id) {
      await sb.from('resumes').delete().eq('id', id)
    },
    async compileLatex(source) {
      const { data, error } = await sb.functions.invoke('compile-latex', { body: { source } })
      let out = data as { ok?: boolean; pdf?: string; pages?: number | null; errors?: { line: number | null; message: string; context?: string }[]; warnings?: string[]; ms?: number; busy?: boolean } | null
      if (error) {
        let payload: (typeof out & { error?: string }) | null = null
        try { payload = await (error as { context?: Response }).context?.json() } catch { /* ignore */ }
        const code = payload?.error
        if (code === 'not_configured') return { ok: false, errors: [], warnings: [], unavailable: true }
        if (code === 'paywall') throw new ApiError('paywall')
        if (code === 'unauthenticated') throw new ApiError('unauthenticated')
        out = payload
        if (!out?.errors) return { ok: false, errors: [{ line: null, message: 'The compiler is not reachable right now. Try again in a moment.' }], warnings: [], unavailable: true }
      }
      const bytes = out?.pdf ? Uint8Array.from(atob(out.pdf), (c) => c.charCodeAt(0)) : undefined
      return { ok: !!out?.ok && !!bytes, pdf: bytes, pages: out?.pages ?? null, errors: out?.errors ?? [], warnings: out?.warnings ?? [], ms: out?.ms, busy: out?.busy }
    },
    async exportLatex(data, template, options) {
      const res = await invoke<{ tex: string }>('export-resume', { data, template, options })
      return res.tex
    },
    async rewriteBullet(bullet, role, level) {
      const res = await invoke<{ text: string }>('rewrite-bullet', { kind: 'bullet', bullet, role, level })
      return res.text
    },
    async rewriteSummary(text, context, level) {
      const res = await invoke<{ text: string }>('rewrite-bullet', { kind: 'summary', text, context, level })
      return res.text
    },
    async getPricing() {
      return await invoke<PricingFeed>('pricing', {})
    },
    async startCheckout(plan, geo, expect) {
      const out = await invoke<{ url: string; session_id: string; test_mode?: boolean }>('create-checkout', { plan, geo, expect, theme: pageTheme() })
      return { url: out.url, sessionId: out.session_id, testMode: !!out.test_mode }
    },
    warmCheckout() {
      void sb.functions.invoke('create-checkout?warm=1', { body: {} }).catch(() => {})
    },
    async confirmSession(sessionId) {
      const out = await invoke<{ status?: string }>('confirm-payment', { session_id: sessionId })
      const s = out?.status
      return s === 'paid' || s === 'failed' || s === 'none' ? s : 'pending'
    },
    async confirmCheckout(paymentId) {
      const out = await invoke<{ ok?: boolean }>('confirm-payment', { payment_id: paymentId })
      return !!out?.ok
    },
  }
}
