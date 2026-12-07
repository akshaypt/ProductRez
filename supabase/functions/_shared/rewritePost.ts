// Pure text helpers for the AI rewrite (no Deno APIs), so the app's tests can run them too.

const BLANK = /\[[^\]\n]{1,30}\]/g

/** Any number the model wrote that appears nowhere in what it was given becomes a placeholder, so nothing is invented. */
export function guardNumbers(out: string, source: string): string {
  const known = new Set(source.match(/\d+(?:[.,]\d+)?/g) ?? [])
  // Standalone numbers only: "B2B", "Q2" and "p95" are names, not figures. Text inside [blanks] is left alone.
  return out.split(/(\[[^\]\n]{1,30}\])/g).map((part, i) => i % 2 ? part : part.replace(/(?<![\w.,])[$₹€£]?\d+(?:[.,]\d+)?(?:\s?%|x\b|k\b|m\b)?(?![A-Za-z\d])/gi, (m) => {
    const n = m.match(/\d+(?:[.,]\d+)?/)?.[0] ?? ''
    if (known.has(n)) return m
    if (/%/.test(m)) return '[X%]'
    if (/^[$₹€£]/.test(m)) return '[$X]'
    return '[N]'
  })).join('')
}

/** Bare blanks such as $X or X% get their brackets, so the app highlights them and blocks compiling until they are filled. */
export function bracketBlanks(s: string): string {
  return s
    .split(/(\[[^\]\n]{1,30}\])/g)
    .map((part, i) => i % 2 ? part : part
      .replace(/(?<![\w[])([$₹€£])X\b/g, '[$1X]')
      .replace(/(?<![\w[])([XY])\s?%/g, '[$1%]')
      .replace(/(?<![\w[])N\s+(users|customers|weeks|months|days|teams|markets)\b/g, '[N $1]'))
    .join('')
}

const FILLER_TIME = /,?\s+(?:with)?in\s+(?:the\s+first\s+)?(?:\[[^\]]*\]\s*(?:days?|weeks?|months?|quarters?|years?)\b|\[[^\]]*\b(?:days?|weeks?|months?|quarters?|years?)\])(?:\s+(?:of|after|post)[\s-](?:launch|go-live|release|rollout|launching))?/gi
const TIME_CUE = /\b(days?|weeks?|months?|quarters?|years?|yrs?|Q[1-4]|H[12]|FY\d{2}|(?:19|20)\d{2}|annual(?:ly)?|monthly|weekly|daily|sprints?)\b/i

/**
 * Drops a timeframe the model tacked on when the original had none ("within [N] months of launch"): it is filler, and a
 * blank the person may not be able to fill.
 */
export function dropFillerTime(out: string, original: string): string {
  const strip = (t: string) => t
    .replace(FILLER_TIME, '')
    .replace(/\s{2,}/g, ' ')
    .replace(/[,\s]+$/, '')
  // A timeframe that is itself only a blank ("within [N] months", left by an earlier rewrite) is not a fact to keep.
  if (TIME_CUE.test(strip(original).replace(BLANK, ' '))) return out
  return strip(out)
}

export const countBlanks = (s: string) => (s.match(BLANK) ?? []).length

/** All clean-up for a rewritten bullet, in order. */
export function cleanBullet(out: string, original: string): string {
  let s = out.replace(/\s+/g, ' ').trim().replace(/^[-•*]\s*/, '').replace(/\.$/, '')
  s = bracketBlanks(s)
  s = guardNumbers(s, original)
  s = dropFillerTime(s, original)
  return s
}

export function cleanSummary(out: string, context: string): string {
  return guardNumbers(bracketBlanks(out.replace(/\s+/g, ' ').trim()), context)
}
