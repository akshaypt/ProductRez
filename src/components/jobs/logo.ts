/**
 * Where a company's logo can come from, best first: the logo a job feed sent, then the icon of the company's own site when
 * Apply goes straight to it. Job boards, applicant tracking systems and forms say nothing about the employer, so they give none.
 */
const NOT_EMPLOYER = /(^|\.)(lever\.co|greenhouse\.io|grnh\.se|ashbyhq\.com|myworkdayjobs\.com|myworkdaysite\.com|workable\.com|smartrecruiters\.com|recruitee\.com|bamboohr\.com|breezy\.hr|jazzhr\.com|icims\.com|taleo\.net|successfactors\.(com|eu)|oraclecloud\.com|jobvite\.com|keka\.com|turbohire\.co|darwinbox\.in|zohorecruit\.(com|in)|freshteam\.com|trakstar\.com|careerpuck\.com|jobsyn\.org|prng\.co|himalayas\.app|remoteok\.com|adzuna\.[a-z.]+|linkedin\.com|indeed\.[a-z.]+|naukri\.com|hirist\.(com|tech)|instahyre\.com|cutshort\.io|wellfound\.com|angel\.co|waphire\.com|glassdoor\.[a-z.]+|google\.com|forms\.gle|typeform\.com|notion\.site|notion\.so)$/i
const TWO_PART = /\.(co|com|org|net|gov|ac|edu|bank|firm|gen|ind)\.[a-z]{2}$/i // idfcfirst.bank.in, x.co.uk

export function siteOf(url: string): string | null {
  let host: string
  try { host = new URL(url).hostname.toLowerCase() } catch { return null }
  if (!host.includes('.') || NOT_EMPLOYER.test(host)) return null
  const parts = host.split('.')
  return parts.slice(TWO_PART.test(host) ? -3 : -2).join('.')
}

export function logoSources(job: { url?: string | null; logo?: string | null }): string[] {
  const out: string[] = []
  if (job.logo) out.push(job.logo)
  const site = job.url ? siteOf(job.url) : null
  if (site && !out.length) out.push(`https://www.google.com/s2/favicons?domain=${site}&sz=128`)
  return out
}

/**
 * Where Apply goes when it is not the company's own careers site or applicant tracking system: a job site or a form.
 * Returns a name to show ("Google Forms", "hirist.com"), or null when Apply goes to the employer.
 */
const THIRD_PARTY = /(^|\.)(linkedin\.com|indeed\.[a-z.]+|naukri\.com|hirist\.(com|tech)|instahyre\.com|cutshort\.io|wellfound\.com|angel\.co|waphire\.com|glassdoor\.[a-z.]+|typeform\.com|notion\.site|notion\.so|forms\.gle|docs\.google\.com|forms\.office\.com)$/i
export function applySite(url: string): string | null {
  let host: string
  try { host = new URL(url).hostname.toLowerCase() } catch { return null }
  if (!THIRD_PARTY.test(host)) return null
  if (/(^|\.)(forms\.gle|docs\.google\.com)$/.test(host)) return 'Google Forms'
  if (/(^|\.)forms\.office\.com$/.test(host)) return 'Microsoft Forms'
  return host.replace(/^(www|in|jobs)\./, '')
}
