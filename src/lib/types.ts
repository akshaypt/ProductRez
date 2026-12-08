import type { ResumeData, ScoreInput, ScoreReport } from '@scoring'
import type { ScoreReport as ScoreReportV2 } from '@ats'
import type { PricingFeed } from './pricing'

export type PlanId = 'month' | 'six_months' | 'lifetime'
export interface AppUser {
  id: string
  email: string
  /** When the account was created (ISO). Missing in the demo build. */
  createdAt?: string
  /** First-run setup, saved on the account so it is asked once per person, not once per browser. */
  setup?: AccountSetup
}
export interface AccountSetup {
  onboarded: boolean
  stage?: 'apm' | 'pm' | 'senior' | 'lead'
  currency?: 'INR' | 'USD' | null
}
export interface Entitlement {
  active: boolean
  plan: PlanId | 'none'
  expiresAt: string | null
  /** When the plan was last set (bought, extended or granted). */
  activatedAt?: string | null
}
/** 'none' = nothing paid yet (still on the form), 'pending' = the bank is still working on it. */
export type CheckoutStatus = 'paid' | 'pending' | 'failed' | 'none'
export interface CheckoutSession { url: string; sessionId: string; testMode: boolean }
/** The latest completed payment, shown on the Account page. */
export interface LastPayment { plan: string; amountPaise: number; currency: string; paidAt: string }
export interface Job {
  id: string
  title: string
  company: string
  location: string
  country: 'US' | 'IN' | 'OTHER'
  workMode: 'remote' | 'hybrid' | 'onsite' | null
  level: 'apm' | 'pm' | 'senior' | 'lead' | null
  url: string
  postedOn: string // YYYY-MM-DD
  sample?: boolean
  /** Categories assigned by the ATS engine when the posting was collected. */
  track?: string | null
  market?: 'india' | 'us' | 'remote_global' | null
  postedAt?: string
  salary?: { min: number; max: number; currency: 'INR' | 'USD' } | null
  skills?: string[]
  /** Years of experience the posting asks for, when it says. */
  yearsRequired?: number | null
  /** The company's logo from the job feed, when it sent one. */
  logo?: string | null
  /** How well this posting fits the signed-in person's latest resume. Absent until they have scored one. */
  match?: { score: number; matched: string[]; missing: string[] } | null
  /** True when a free account is previewing a match: no apply link. */
  locked?: boolean
}
export type ResourceKind = 'video' | 'article' | 'newsletter' | 'podcast' | 'book' | 'course' | 'tool' | 'template'
export interface Resource {
  id: string
  title: string
  url: string
  source: string
  kind: ResourceKind
  topics: string[]
  level: 'beginner' | 'intermediate' | 'advanced'
  minutes: number | null
  why: string
}
export interface LearningPath {
  id: string
  /** The path's own page: /learn/<slug>. Kept apart from the id, which analytics and saved progress use. */
  slug: string
  title: string
  blurb: string
  /** The page's title and search description; {n} in the description is the number of resources in the path. */
  metaTitle: string
  metaDescription: string
  weeks: number
  steps: { week: number; title: string; ids: string[] }[]
}
export type Progress = Record<string, { done?: boolean; bookmarked?: boolean }>

export interface BuildOpts {
  paper: 'a4' | 'letter'
  fontSize: 10 | 11
  accent: string
  boldMetrics: boolean
}
export interface CompileError {
  line: number | null
  message: string
  context?: string
}
export interface CompileResult {
  ok: boolean
  /** PDF bytes, when ok. */
  pdf?: Uint8Array
  pages?: number | null
  errors: CompileError[]
  warnings: string[]
  ms?: number
  /** No compiler is configured (or reachable). The caller falls back to the in-page preview. */
  unavailable?: boolean
  busy?: boolean
}
export interface StoredResume {
  id: string
  title: string
  template: string
  options: BuildOpts
  data: ResumeData
  updatedAt: string
}

export type ApiErrorCode = 'free_score_used' | 'paywall' | 'unauthenticated' | 'ai_not_configured' | 'payments_not_configured' | 'unknown' | 'cancelled'
  | 'geo_required' | 'price_changed' | 'already_lifetime'
export class ApiError extends Error {
  constructor(
    public code: ApiErrorCode,
    message?: string,
  ) {
    super(message ?? code)
  }
}

/** The latest resume check kept against an account (one per account; a new upload replaces it). */
export interface LatestScan {
  fileName: string
  picks: { level: string | null; track: string | null; company: string | null; currency?: 'INR' | 'USD' | null }
  report: ScoreReportV2
  updatedAt: string
}

/** Pay the person has told us about. INR is in lakhs per year (CTC), USD in thousands per year. Only the owner can read it. */
export interface UserPay {
  currency: 'INR' | 'USD'
  current: number | null
  expected: number | null
}

export interface Api {
  mode: 'supabase' | 'demo'
  getUser(): Promise<AppUser | null>
  onAuthChange(cb: (u: AppUser | null) => void): () => void
  /** Marks first-run setup as done on the account, with what it settled. */
  saveSetup(s: AccountSetup): Promise<void>
  sendCode(email: string): Promise<void>
  verifyCode(email: string, code: string): Promise<void>
  signInWithGoogle(): Promise<void>
  signOut(): Promise<void>
  deleteAccount(): Promise<void>
  getEntitlement(): Promise<Entitlement>
  getLastPayment(): Promise<LastPayment | null>
  getSavedScore(): Promise<ScoreReport | null>
  getLatestScan(): Promise<LatestScan | null>
  saveLatestScan(s: Omit<LatestScan, 'updatedAt'>): Promise<void>
  deleteLatestScan(): Promise<void>
  getPay(): Promise<UserPay | null>
  savePay(p: UserPay): Promise<void>
  /** Saves a resume check as data (see the Terms and Privacy pages). Never throws into the caller's flow: callers ignore failures. */
  collectResume(payload: Record<string, unknown>): Promise<void>
  scoreResume(input: ScoreInput): Promise<ScoreReport>
  jobCounts(): Promise<{ US: number; IN: number; total: number }>
  listJobs(): Promise<Job[]>
  /** The full posting text of one role (paid accounts). Null when there is none. */
  jobDescription(id: string): Promise<string | null>
  /** The top matches a free account may preview (no links). Empty when there is nothing to match yet. */
  peekMatches(): Promise<Job[]>
  listResources(): Promise<{ resources: Resource[]; paths: LearningPath[] }>
  getProgress(): Promise<Progress>
  setProgress(resourceId: string, patch: { done?: boolean; bookmarked?: boolean }): Promise<void>
  listResumes(): Promise<StoredResume[]>
  saveResume(r: StoredResume): Promise<void>
  deleteResume(id: string): Promise<void>
  exportLatex(data: ResumeData, template: string, options: BuildOpts): Promise<string>
  /** Compiles LaTeX to a real PDF on the compiler service. `unavailable` means no compiler is set up here. */
  compileLatex(source: string): Promise<CompileResult>
  /** One AI rewrite of a bullet. Numbers the person never gave come back as placeholders like [X%]. */
  rewriteBullet(bullet: string, role: string, level: string): Promise<string>
  /** One AI rewrite of the summary, grounded only in the resume's own facts. */
  rewriteSummary(text: string, context: SummaryContext, level: string): Promise<string>
  /** Public price list and launch seats (see src/lib/pricing.ts). */
  getPricing(): Promise<PricingFeed>
  /**
   * Creates a checkout for a plan. `geo` is the signed visitor country from /api/geo and `expect` the price the page showed:
   * the server refuses with `price_changed` if it would charge anything else. Returns null when there is nothing to pay
   * (the demo build grants the plan straight away).
   */
  startCheckout(plan: PlanId, geo: string | null, expect: { amount: number; currency: string }): Promise<CheckoutSession | null>
  /** After checkout: asks the server to read the payment from Dodo and update access. */
  confirmCheckout(paymentId: string): Promise<boolean>
  /** Asks the server to look up the payment for a checkout this user started (straight from Dodo) and unlock it if paid. */
  confirmSession(sessionId: string): Promise<CheckoutStatus>
  /** Wakes the checkout function so the first click doesn't pay for its cold start. Never throws. */
  warmCheckout(): void
}

/** Facts from the resume the summary rewrite may use. `years` is worked out by the app from the role dates. */
export interface SummaryContext {
  headline: string
  years: number | null
  roles: string[]
  highlights: string[]
  skills: string
}
