import {
  AUTOMATION_EFFICIENCY_PATTERN,
  BASELINE_DELTA_PATTERN,
  BUILD_OR_LEAD_PATTERN,
  BUSINESS_METRIC_WORDS,
  CHANGE_WORDS,
  COMPETENCIES,
  findBuzzwords,
  FIRST_PERSON,
  GUARDRAIL_PATTERN,
  IMPACT_CLAIM_PATTERN,
  METRIC_PATTERNS,
  RELATIVE_CHANGE_PATTERN,
  STRONG_VERBS,
  TRACK_KB,
  TRENDING_SKILLS_2026,
  WEAK_OPENERS,
} from '../kb/index.ts'
import type { BulletFlag, BulletReview, PmTrack } from '../types.ts'

const wordsOf = (s: string) => s.split(/\s+/).filter(Boolean)
/** A money amount or a large scaled figure ("$2M", "₹4 Cr", "1.2M MAU"), which next to a business metric is a result on its own. */
const AMOUNT_PATTERN = /[$₹€£]\s?\d|\b(?:rs\.?|inr|usd)\s?\d|\d[\d,.]*\s?(?:k|m|mn|bn|cr|crores?|lakhs?|million|billion)\b/i
export const firstWord = (s: string) => (s.match(/^[A-Za-z][A-Za-z'-]*/)?.[0] ?? '').toLowerCase()

export function hasMetric(text: string): boolean {
  return METRIC_PATTERNS.some((re) => re.test(text))
}

export function isWeakOpening(text: string): boolean {
  return WEAK_OPENERS.some((re) => re.test(text))
}

function looksLikeActionVerb(w: string): boolean {
  if (STRONG_VERBS.has(w)) return true
  return (
    /(ed)$/.test(w) &&
    w.length > 4 &&
    !/^(during|nothing|something|anything|everything|string|king|ring|bring)$/.test(w)
  )
}

export function reviewBullet(
  text: string,
  section: BulletReview['section'],
  context: string,
  roleIndex: number,
  isCurrentRole: boolean,
  track: PmTrack = 'generalist',
  index = 0,
): BulletReview {
  const flags: BulletFlag[] = []
  // Unfilled blanks from a rewrite ("lifting [metric] from [baseline] to [result]") are not numbers yet, so they earn no credit.
  const t = text.replace(/\[[^\]\n]{1,30}\]/g, ' ').replace(/\s{2,}/g, ' ')
  const w = wordsOf(text)
  const n = w.length
  const metric = hasMetric(t)
  const outcome = BUSINESS_METRIC_WORDS.test(text)
  const change = CHANGE_WORDS.test(text)
  const baselineDelta = BASELINE_DELTA_PATTERN.test(t)
  const guardrail = GUARDRAIL_PATTERN.test(text)
  const trackKb = TRACK_KB[track]
  const hasTrackKpi = trackKb.coreKpisPattern.test(text)
  const lead = firstWord(text)

  // A bullet is only asked for a number when it claims a result. "Architected the workflow engine behind loan approvals" describes
  // scope and needs none; "Improved onboarding" claims an effect and should say by how much.
  const claims = IMPACT_CLAIM_PATTERN.test(text)
  const scope = BUILD_OR_LEAD_PATTERN.test(text)
  const needsMetric = claims && !metric

  // A number is a result only when it shows a change ("from 31% to 47%", "by 18%", "2.4x", "grew") or a business amount ("₹4 Cr GMV").
  // A bare count of activity ("Wrote 25 PRDs", "Ran 18 sprint reviews", "Attended 50+ customer calls") shows scale, not impact: it still
  // counts as quantified, but scores like a scope bullet.
  const resultNumber =
    metric &&
    (change || baselineDelta || claims || RELATIVE_CHANGE_PATTERN.test(t) || (outcome && AMOUNT_PATTERN.test(t)))
  let impact: 0 | 1 | 2 | 3 = 0
  if (resultNumber && outcome && (change || baselineDelta)) impact = 3
  else if (resultNumber) impact = 2
  else if (metric || (outcome && change) || (scope && !needsMetric)) impact = 1

  if (needsMetric) flags.push('no-metric')
  // Only ask for a before/after when a claim is backed by a bare count or amount. A percentage, a multiple or "from X to Y" is already one.
  else if (metric && claims && !baselineDelta && !RELATIVE_CHANGE_PATTERN.test(t)) flags.push('no-baseline-delta')

  if (isWeakOpening(text)) {
    flags.push('weak-verb')
  } else if (!looksLikeActionVerb(lead) && !/^(ex-)?[a-z]+(ed)$/.test(lead)) {
    flags.push('no-verb')
  } else if (!isCurrentRole && /^(lead|manage|own|drive|build|launch|define|run|create|design)s?$/.test(lead)) {
    flags.push('weak-verb')
  }

  if (AUTOMATION_EFFICIENCY_PATTERN.test(text) && metric && !guardrail) {
    flags.push('missing-guardrail')
  }
  if (!metric && !outcome && !scope && !claims) flags.push('activity-only')
  if (n > 38) flags.push('too-long')
  if (n < 8) flags.push('too-short')
  if (FIRST_PERSON.test(text)) flags.push('first-person')
  if (/\b(was|were|been|being|is|are)\s+(\w+ly\s+)?\w+(ed|en)\b/i.test(text) && !/^\w+ed\b/i.test(text)) {
    flags.push('passive')
  }
  if (findBuzzwords(text).length > 0) flags.push('buzzword')

  const competencies = COMPETENCIES.filter((c) => c.pattern.test(text)).map((c) => c.id)
  const trendingSignals = TRENDING_SKILLS_2026.filter(
    (t) => t.proofPattern.test(text) || t.mentionPattern.test(text),
  ).map((t) => t.id)

  return {
    text,
    section,
    context,
    roleIndex,
    index,
    ref: index > 0 ? `${context} · bullet ${index}` : context,
    needsMetric,
    impact,
    words: n,
    hasMetric: metric,
    hasBaselineDelta: baselineDelta,
    hasGuardrail: guardrail,
    hasTrackKpi,
    flags,
    competencies,
    trendingSignals,
  }
}

/** Flags that mean a bullet has a real problem to fix. Scope-only bullets without a number and bullets that merely lack a before/after are fine. */
const PROBLEM_FLAGS: BulletFlag[] = ['no-metric', 'weak-verb', 'no-verb', 'activity-only', 'passive', 'missing-guardrail', 'first-person']
export const isWeakBullet = (b: BulletReview): boolean => b.flags.some((f) => PROBLEM_FLAGS.includes(f))
