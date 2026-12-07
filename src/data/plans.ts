import type { PlanId } from '../lib/types'

// What each plan is. What it costs lives in the database (public.plan_prices) and reaches the page through src/lib/pricing.ts.
export interface Plan {
  id: PlanId
  name: string
  blurb: string
}

export const PLANS: Plan[] = [
  { id: 'month', name: '1 month', blurb: 'Sprint through a job hunt.' },
  { id: 'six_months', name: '6 months', blurb: 'A full search cycle, interviews included.' },
  { id: 'lifetime', name: 'Lifetime', blurb: 'Every future job search, every new feature.' },
]

export const planName = (id: string) => PLANS.find((p) => p.id === id)?.name ?? 'Pro'

export const PAID_FEATURES = [
  'PM Resume Builder with 7 ATS-safe LaTeX templates',
  'Fix what the score finds: bullet-by-bullet rewrites in the Builder',
  'Early Access PM jobs from company job boards, ranked by how well they match your resume',
  'Curated videos, articles, books & learning paths',
  'Bullet coach with AI rewrites that never invent metrics',
]
