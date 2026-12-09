import { PII_PATTERNS, SECTION_ALIASES, TITLE_WORDS } from '../kb/index.ts'
import type { ExperienceItem, ParseArtifacts, ParseResult, ResumeData } from '../types.ts'

const MONTHS =
  '(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)'
// "Jan 2021", "01/2021", "2021-01" (ISO month), "Jan '21" or "Jan 21" (two-digit year), "2021"
const DATE = `(?:${MONTHS}\\.?\\s*['’]\\s?\\d{2}(?!\\d)|${MONTHS}\\.?\\s+\\d{4}|${MONTHS}\\.?\\s+\\d{2}(?![\\d:])|\\d{1,2}\\/\\d{4}|\\d{4}-(?:0[1-9]|1[0-2])(?!\\d)|\\d{4})`
// "Present", and the Indian "Till date" / "To date" / "Till now"
const PRESENT = '(?:present|current|now|today|ongoing|till\\s+(?:date|now)|to\\s+date|date)'
export const DATE_RANGE = new RegExp(`(${DATE})\\s*(?:-|–|—|to|until|till)\\s*(${DATE}|${PRESENT})`, 'i')

const MON3 = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']
/** Rewrites a matched date to "Jan 2021" (or "2021" / "01/2021") so every later step reads one form. */
export function normalizeDate(raw: string, now = new Date()): string {
  const s = raw.trim()
  const iso = s.match(/^(\d{4})-(\d{2})$/)
  if (iso) return `${MON3[parseInt(iso[2], 10) - 1][0].toUpperCase()}${MON3[parseInt(iso[2], 10) - 1].slice(1)} ${iso[1]}`
  const short = s.match(new RegExp(`^(${MONTHS})\\.?\\s*['’]?\\s?(\\d{2})$`, 'i'))
  if (short) {
    const yy = parseInt(short[2], 10)
    // A two-digit year up to next year is this century; anything later is the last one ("Jun 98").
    const year = yy <= (now.getFullYear() % 100) + 1 ? 2000 + yy : 1900 + yy
    const m = short[1].slice(0, 3).toLowerCase()
    return `${m[0].toUpperCase()}${m.slice(1)} ${year}`
  }
  return s
}
const SINGLE_YEAR = /\b(19|20)\d{2}\b/

const BULLET_START = /^\s*(?:[•●▪■◦‣∙·○◆▸►➢➤✓✔*]|[-–—](?=\s)|\d{1,2}[.)](?=\s)|[a-z][.)](?=\s))\s*/
const EMAIL = /[\w.+-]+@[\w-]+\.[\w.-]+/
const PHONE = /(?:\+?\d{1,3}[\s.-]?)?(?:\(?\d{3}\)?[\s.-]?)\d{3}[\s.-]?\d{4}|\+?\d{2}[\s-]?\d{5}[\s-]?\d{5}/
const LINKEDIN = /(?:https?:\/\/)?(?:www\.)?linkedin\.com\/in\/[\w-]+\/?/i
const GITHUB = /(?:https?:\/\/)?(?:www\.)?github\.com\/[\w-]+\/?/i
const PORTFOLIO_HINT = /(?:notion\.site|substack\.com|medium\.com|behance\.net|dribbble\.com|figma\.com|vercel\.app|netlify\.app|framer\.website|portfolio|product\s*teardown)/i
const URL = /(?:https?:\/\/)?(?:www\.)?(?:[\w-]+\.)+(?:com|io|dev|me|co|net|org|in|app|design|xyz|site|ai)(?:\/[\w\-./?=%&#]*)?/i

let uid = 0
const id = (p: string) => `${p}${++uid}`

export function normalizeText(raw: string): string {
  return raw
    .replace(/\r\n?/g, '\n')
    .replace(/\u00a0/g, ' ')
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/\u00ad/g, '')
    .replace(/([a-z])-\n([a-z])/g, '$1$2') // a word hyphenated across a line break ("Prod-\nuct")
    .replace(/ {3,}|\t+/g, '\t')
    .replace(/ {2}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

/** The name a resume's "extra" heading gets in the Writer: Certifications and Achievements are standard; others keep their own. */
export function extraTitle(heading: string): string {
  const h = heading.replace(/[:：]\s*$/, '').trim()
  if (/certif|licen[cs]e|courses?\b|training/i.test(h)) return 'Certifications'
  if (/award|honou?r|achiev|accomplish|recognition/i.test(h)) return 'Achievements'
  const t = h.toLowerCase()
  return t.charAt(0).toUpperCase() + t.slice(1)
}

function sectionOf(line: string): keyof typeof SECTION_ALIASES | null {
  const t = line.replace(/[:：]\s*$/, '').replace(/\s+/g, ' ').trim()
  if (!t || t.length > 48) return null
  if (BULLET_START.test(t) && !/^[A-Za-z]/.test(t)) return null
  for (const [key, re] of Object.entries(SECTION_ALIASES)) {
    if (re.test(t)) return key as keyof typeof SECTION_ALIASES
  }
  return null
}

/** Section headings outside the standard set. Their content is used, but they don't count as standard sections. */
const LINKS_HEADING = /^(work\s+samples?|samples|portfolio|links|online\s+profiles?|profiles?\s+(&|and)\s+links)$/i

/** A heading written on the same line as its text: "Summary: Product manager with…", "PROFILE — Product manager…". */
function inlineSection(line: string): { section: keyof typeof SECTION_ALIASES; rest: string } | null {
  const m = line.match(/^([A-Za-z][A-Za-z &]{2,40}?)\s*(?:[:：|]|\s[–—-]\s|\t)\s*(.{20,})$/)
  if (!m) return null
  // Only for the summary: "Skills: SQL, Python" or "Languages: English" stay labelled lines inside their section
  const section = sectionOf(m[1])
  return section === 'summary' ? { section, rest: m[2].trim() } : null
}

/** Prose rather than a contact or title line: a sentence of eight or more words. */
function isProse(t: string): boolean {
  const words = t.split(/\s+/)
  if (words.length < 8 || EMAIL.test(t) || LINKEDIN.test(t) || /^\+?\d[\d\s().-]{7,}/.test(t)) return false
  if ((t.match(/[|•·]/g) ?? []).length >= 2) return false // "Senior PM | Fintech | Payments" is a headline
  const lower = words.filter((w) => /^[a-z]/.test(w)).length
  return lower / words.length >= 0.35 && (/[.!]$/.test(t) || t.length >= 60)
}

function looksLikeHeader(line: string): boolean {
  if (DATE_RANGE.test(line)) return true
  const words = line.split(/\s+/)
  if (words.length > 9 || line.length > 70) return false
  if (/[.!?]$/.test(line)) return false
  const caps = words.filter((w) => /^[A-Z0-9(&]/.test(w)).length
  return caps / words.length >= 0.6
}

export function logicalLines(text: string): { text: string; bullet: boolean; tabCount: number; subhead?: boolean }[] {
  const raw = normalizeText(text).split('\n').map((l) => l.trim())
  const out: { text: string; bullet: boolean; tabCount: number; subhead?: boolean }[] = []
  for (const line of raw) {
    if (!line) {
      out.push({ text: '', bullet: false, tabCount: 0 })
      continue
    }
    const tabCount = (line.match(/\t/g) ?? []).length
    const isBullet = BULLET_START.test(line) && line.replace(BULLET_START, '').length > 0
    if (isBullet) {
      out.push({ text: line.replace(BULLET_START, '').replace(/\t+/g, ' ').trim(), bullet: true, tabCount })
      continue
    }
    const prev = out[out.length - 1]
    const startsLower = /^[a-z(]/.test(line)
    const isHeading = !!sectionOf(line)
    // "Engineering leadership" under a bullet that has already ended its sentence is a label inside the role, not more of that bullet
    const subhead = !!prev?.bullet && /[.!?]$/.test(prev.text) && /^[A-Z]/.test(line) && !/[.!?,;:]$/.test(line) && line.split(/\s+/).length <= 5 && line.length <= 40 && !DATE_RANGE.test(line)
    // A word broken across lines with a hyphen joins back into one word
    if (prev && prev.text && !isHeading && /[a-z]-$/.test(prev.text) && /^[a-z]/.test(line)) {
      prev.text = prev.text.slice(0, -1) + line
      continue
    }
    if (
      prev &&
      prev.text &&
      !isHeading &&
      !subhead &&
      !DATE_RANGE.test(line) &&
      (prev.bullet || prev.text.length > 70) &&
      (startsLower ||
        (prev.bullet && prev.text.length >= 85 && !looksLikeHeader(line)) ||
        /[,;:&(]$|\b(and|or|to|for|with|of|in|on|by|the|a)$/i.test(prev.text))
    ) {
      prev.text = `${prev.text} ${line}`.replace(/\s+/g, ' ')
      continue
    }
    out.push({ text: line, bullet: false, tabCount, ...(subhead ? { subhead: true } : {}) })
  }
  return out
}

function parseMonthYear(s: string, now: Date): number | null {
  if (!s) return null
  if (/present|current|now|today|ongoing/i.test(s)) return now.getFullYear() + now.getMonth() / 12
  const ym = s.match(/(19|20)\d{2}/)
  if (!ym) return null
  const y = parseInt(ym[0], 10)
  const mm = s.toLowerCase().match(/jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec/)
  const numM = s.match(/^(\d{1,2})\/\d{4}$/)
  let m = 5
  if (mm) m = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'].indexOf(mm[0])
  else if (numM) m = Math.max(0, Math.min(11, parseInt(numM[1], 10) - 1))
  return y + m / 12
}

// A city, state, country or work mode at the end of a role line. A place is never the company.
const PLACE =
  /^(?:remote|hybrid|on-?site|in[- ]office|wfh|work from home|anywhere|worldwide|india|usa|u\.?s\.?a?|united states(?: of america)?|united kingdom|uk|uae|united arab emirates|singapore|canada|germany|netherlands|ireland|france|spain|australia|new zealand|japan|indonesia|philippines|vietnam|malaysia|nepal|sri lanka|bangladesh|pakistan|saudi arabia|ksa|qatar|oman|bahrain|kuwait|kenya|nigeria|south africa|europe|apac|emea|ncr|delhi ncr|bengaluru|bangalore|mumbai|navi mumbai|thane|delhi|new delhi|gurgaon|gurugram|noida|greater noida|faridabad|ghaziabad|hyderabad|secunderabad|pune|chennai|kolkata|ahmedabad|gandhinagar|kochi|cochin|trivandrum|thiruvananthapuram|jaipur|chandigarh|mohali|indore|bhopal|coimbatore|mysore|mysuru|mangalore|mangaluru|nagpur|surat|vadodara|lucknow|kanpur|patna|bhubaneswar|visakhapatnam|vizag|vijayawada|goa|karnataka|maharashtra|telangana|tamil nadu|haryana|uttar pradesh|west bengal|gujarat|kerala|rajasthan|punjab|madhya pradesh|andhra pradesh|odisha|bihar|dubai|abu dhabi|sharjah|riyadh|jeddah|doha|muscat|london|manchester|berlin|munich|amsterdam|dublin|paris|zurich|stockholm|toronto|vancouver|montreal|sydney|melbourne|tokyo|jakarta|new york|new york city|nyc|brooklyn|san francisco|sf|bay area|san francisco bay area|seattle|austin|boston|chicago|los angeles|la|denver|atlanta|miami|dallas|houston|washington|washington dc|washington d\.?c\.?|dc|mountain view|palo alto|menlo park|sunnyvale|san jose|santa clara|cupertino|redmond|bellevue|san diego|portland|philadelphia|pittsburgh|salt lake city|raleigh)$/i
const US_STATE = /^(?:AL|AK|AZ|AR|CA|CO|CT|DE|FL|GA|HI|ID|IL|IN|IA|KS|KY|LA|ME|MD|MA|MI|MN|MS|MO|MT|NE|NV|NH|NJ|NM|NY|NC|ND|OH|OK|OR|PA|RI|SC|SD|TN|TX|UT|VT|VA|WA|WV|WI|WY|DC)$/
const isPlace = (s: string): boolean => {
  const t = s.trim().replace(/\s*\([^)]*\)$/, '').replace(/\.$/, '')
  return !!t && (PLACE.test(t) || US_STATE.test(t))
}

/** Splits the places off the end of a segment: "Swiggy, Bengaluru, India" is company "Swiggy" in "Bengaluru, India". */
function peelPlace(seg: string): { core: string; place: string } {
  const parts = seg.split(/\s*,\s*/).filter(Boolean)
  const place: string[] = []
  while (parts.length && isPlace(parts[parts.length - 1])) {
    const p = parts.pop()!
    place.unshift(p)
    // "Palo Alto, CA": the part before a US state code is its city, even a city the list does not know.
    if (US_STATE.test(p.trim()) && parts.length && !isPlace(parts[parts.length - 1])) place.unshift(parts.pop()!)
  }
  return { core: parts.join(', '), place: place.join(', ') }
}

// Words that follow a title without naming a company: levels ("II", "L5") and teams ("Growth", "Payments").
const TITLE_TAIL = /^(?:i{1,3}|iv|vi{0,3}|\d+|l\d+|sde-?\d*|sr\.?|jr\.?|growth|payments?|platform|data|ai|ml|genai|llm|mobile|web|backend|frontend|full-?stack|infra(?:structure)?|security|consumer|enterprise|b2b|b2c|saas|core|search|ads|risk|lending|cards|checkout|onboarding|marketplace|commerce|analytics|research|design|operations|ops|strategy|technical|tech|digital|cloud|devops|qa|test|automation|android|ios|apps?|apis?|integrations?|partnerships?|monetization|retention|engagement|discovery|experience|crm|erp|fintech|healthtech|edtech|team|internship|engineering|product|sales|marketing|support|finance|hr)$/i

/**
 * "Software Engineer Finlo, Bengaluru" with no separator: a title, a name, then a place. When nothing else on the
 * line names the company, the capitalised words after the last title word are the company.
 */
function splitTitleCompany(s: string): { title: string; company: string } | null {
  const words = s.split(/\s+/)
  let last = -1
  words.forEach((w, i) => { if (TITLE_WORDS.test(w)) last = i })
  const tail = words.slice(last + 1)
  if (last < 0 || tail.length < 1 || tail.length > 3) return null
  if (!tail.every((w) => /^[A-Z0-9][\w&.'-]*$/.test(w)) || tail.some((w) => TITLE_TAIL.test(w))) return null
  return { title: words.slice(0, last + 1).join(' '), company: tail.join(' ') }
}

function splitHeader(
  lines: string[],
  now: Date,
): Pick<ExperienceItem, 'company' | 'title' | 'location' | 'start' | 'end' | 'months'> {
  let start = ''
  let end = ''
  const rest: string[] = []
  for (const l of lines) {
    const m = l.match(DATE_RANGE)
    if (m) {
      start = normalizeDate(m[1], now)
      end = /\d/.test(m[2]) ? normalizeDate(m[2], now) : 'Present'
      const remainder = l.replace(DATE_RANGE, '').replace(/[|•·,–—-]\s*$/g, '').trim()
      if (remainder) rest.push(remainder)
    } else rest.push(l)
  }

  const segs = rest
    .flatMap((r) => r.split(/\t+|\s+[|•·]\s+|\s+[–—]\s+|\s+-\s+/))
    .map((s) => s.trim())
    .filter(Boolean)

  let title = ''
  let company = ''
  let location = ''
  let placedTitle = '' // a title that sat right before a place, as in "Software Engineer Finlo, Bengaluru"
  for (const seg of segs) {
    const { core: s, place } = peelPlace(seg)
    if (place) location ||= place
    if (!s) continue
    if (place && !title && !company && !s.includes(',') && TITLE_WORDS.test(s)) placedTitle = s
    const at = s.match(/^(.*?)\s+(?:at|@)\s+(.*)$/i)
    if (at && TITLE_WORDS.test(at[1])) {
      title ||= at[1]
      company ||= at[2]
      continue
    }
    const tc = s.match(/^([^,]+),\s+(.+)$/)
    if (!title && tc && TITLE_WORDS.test(tc[1]) && !/^[A-Z]{2}$/.test(tc[2].trim()) && tc[1].split(/\s+/).length <= 6) {
      title = tc[1].trim()
      company ||= tc[2].trim()
      continue
    }
    if (!title && TITLE_WORDS.test(s) && s.split(/\s+/).length <= 8) title = s
    else if (!location && /,\s*[A-Z]{2}\b|\b(remote|india|usa|united states|uk|canada|bengaluru|bangalore|mumbai|delhi|gurugram|hyderabad)\b/i.test(s) && s.length < 40) location = s
    else if (!company) company = s
    else if (!title) title = s
  }
  if (!company && placedTitle && title === placedTitle) {
    const tc = splitTitleCompany(title)
    if (tc) ({ title, company } = tc)
  }
  if (!location && company) {
    const m = company.match(/^(.*?),\s*([A-Z][A-Za-z .]+(?:,\s*[A-Z]{2,})?)$/)
    if (m && m[1].length > 1) {
      company = m[1]
      location = m[2]
    }
  }
  const sVal = parseMonthYear(start, now)
  const eVal = parseMonthYear(end, now)
  // Month ranges count both ends: "Jan 2021 – Dec 2022" is 24 months. Year-only ranges ("2018 – 2021") stay as the plain difference.
  const hasMonth = (s: string) => /jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec|^\d{1,2}\/\d{4}$/i.test(s)
  const inclusive = hasMonth(start) && (end === 'Present' || hasMonth(end)) ? 1 : 0
  const months = sVal !== null && eVal !== null && eVal >= sVal ? Math.max(1, Math.round((eVal - sVal) * 12) + inclusive) : null
  return { company, title, location, start, end, months }
}

const DEGREE_LONG = /\b(bachelor\w*|master\w*|doctor\w*|diploma|degree|ph\.?\s?d|mba|pgdm|pgp|b\.?\s?tech|m\.?\s?tech|b\.?\s?sc|m\.?\s?sc|bba|bca|mca|b\.?\s?com|m\.?\s?com|engineering|graduat\w*)\b/i
// "B.E.", "M.S.", or "BS Computer Science" / "MS in"; a bare "MA" or "MS" at the end ("Cambridge, MA") is a US state, not a degree
const DEGREE_SHORT = /\b[BM]\.\s?[ASE]\.?(?=[\s,]|$)|\b(BS|BA|BE|MS|MA|ME)\b(?=\s+(in\b|[A-Z][a-z]))/
const DEGREE_WORDS = { test: (t: string) => DEGREE_LONG.test(t) || DEGREE_SHORT.test(t) }
const SCHOOL_WORDS = /\b(university|universit\w+|institute|college|school|academy|polytechnic|iit|iim|nit|iiit|bits)\b/i

const SINGLE_YEAR_ONLY = /^\s*(19|20)\d{2}\s*$/

/**
 * Works out which part of an education entry is the school and which is the degree from what the words say, not from their order:
 * "B.E. IT" / "DBIT, University of Mumbai" on two lines either way round, or on one line ("MBA, IIM Ahmedabad | 2019 - 2021",
 * "IIT Delhi | B.Tech, Computer Science"). Falls back to "school first" when the words do not tell.
 */
export function schoolAndDegree(lines: string[]): { school: string; degree: string } {
  const clean = (h: string) => h.replace(DATE_RANGE, '').replace(SINGLE_YEAR_ONLY, '').replace(/^[\s,|–—-]+|[\s,|–—-]+$/g, '').replace(/\s+/g, ' ').trim()
  const isSchool = (t: string) => SCHOOL_WORDS.test(t)
  const isDegree = (t: string) => DEGREE_WORDS.test(t)
  // pieces: each line, split on " | ", " – " or " - " separators; dates and empty pieces dropped
  let segs = lines.flatMap((l) => l.replace(DATE_RANGE, ' ').split(/\s+[|•·]\s+|\s*\|\s*|\s+[–—]\s+|\s+-\s+/)).map(clean).filter(Boolean)
  // one piece holding both ("Bachelor of Engineering, IT, University of Mumbai"): cut at the comma where the other kind starts
  segs = segs.flatMap((t) => {
    if (!(isSchool(t) && isDegree(t))) return [t]
    const parts = t.split(/,\s*/)
    if (parts.length < 2) return [t]
    const firstIsDegree = isDegree(parts[0]) && !isSchool(parts[0])
    const firstIsSchool = isSchool(parts[0]) && !isDegree(parts[0])
    const k = parts.findIndex((p, i) => i > 0 && (firstIsDegree ? isSchool(p) : firstIsSchool ? isDegree(p) : false))
    return k > 0 ? [parts.slice(0, k).join(', '), parts.slice(k).join(', ')] : [t]
  })
  let school = segs.find((t) => isSchool(t) && !isDegree(t)) ?? segs.find(isSchool) ?? ''
  let degree = segs.find((t) => t !== school && isDegree(t)) ?? ''
  const rest = segs.filter((t) => t !== school && t !== degree)
  if (!school) school = rest.shift() ?? ''
  if (!degree) degree = rest.shift() ?? ''
  return { school, degree }
}

export function parseResume(rawText: string, now = new Date()): ParseResult {
  uid = 0
  const lines = logicalLines(rawText)
  const flat = (t: string) => t.replace(/\t+/g, ' ').trim()
  const plain = lines.map((l) => flat(l.text))
  const joinedPlain = plain.join('\n')
  const wordCount = plain.join(' ').split(/\s+/).filter(Boolean).length

  const data: ResumeData = {
    basics: { name: '', headline: '', email: '', phone: '', location: '', linkedin: '', portfolio: '', github: '', website: '' },
    summary: '',
    experience: [],
    projects: [],
    education: [],
    skills: [],
    extras: [],
  }

  let firstSection = lines.findIndex((l) => !l.bullet && (sectionOf(l.text) || inlineSection(flat(l.text))))
  if (firstSection === -1) firstSection = Math.min(lines.length, 6)
  const head = lines.slice(0, firstSection).filter((l) => l.text)
  const headText = head.map((l) => l.text).join('\n')

  data.basics.email = headText.match(EMAIL)?.[0] ?? joinedPlain.match(EMAIL)?.[0] ?? ''
  data.basics.phone = headText.match(PHONE)?.[0]?.trim() ?? ''
  data.basics.linkedin = (headText.match(LINKEDIN) ?? joinedPlain.match(LINKEDIN))?.[0] ?? ''
  data.basics.github = (headText.match(GITHUB) ?? joinedPlain.match(GITHUB))?.[0] ?? ''

  // Scan for links only after removing email addresses, so the domain in a@gmail.com is never read as a website.
  const urls = headText.replace(new RegExp(EMAIL.source, 'gi'), ' ').match(new RegExp(URL, 'gi')) ?? []
  const extraUrls = urls.filter((u) => !/linkedin|github|@/i.test(u) && !EMAIL.test(u))
  data.basics.portfolio = extraUrls.find((u) => PORTFOLIO_HINT.test(u)) ?? ''
  data.basics.website = extraUrls.find((u) => u !== data.basics.portfolio) ?? ''

  const firstLine = head[0]?.text ?? ''
  if (firstLine && !EMAIL.test(firstLine) && firstLine.split(/\s+/).length <= 5) data.basics.name = firstLine
  const second = head[1]?.text ?? ''
  if (second && !EMAIL.test(second) && !PHONE.test(second) && !URL.test(second) && second.length < 90 && !isProse(second)) data.basics.headline = second
  const locM = headText.match(/\b([A-Z][a-zA-Z .]+,\s*(?:[A-Z]{2}|India|USA|United States|Remote))\b/)
  data.basics.location = locM?.[1] ?? ''

  const sectionsFound: string[] = []
  let current: keyof typeof SECTION_ALIASES | 'head' = 'head'
  const buckets: Record<string, { text: string; bullet: boolean }[]> = {}
  // Lines under "extra" headings, kept per heading so Certifications and Achievements stay their own sections
  const extraGroups: { title: string; lines: string[] }[] = []
  for (let i = firstSection; i < lines.length; i++) {
    const l = lines[i]
    if (!l.bullet && LINKS_HEADING.test(flat(l.text).replace(/[:：]\s*$/, ''))) {
      current = 'links' as never
      buckets.links ??= []
      continue
    }
    const s = !l.bullet ? sectionOf(l.text) : null
    const inline = !l.bullet && !s ? inlineSection(flat(l.text)) : null
    if (s || inline) {
      const key = (s ?? inline!.section) as keyof typeof SECTION_ALIASES
      current = key
      if (!sectionsFound.includes(key)) sectionsFound.push(key)
      buckets[key] ??= []
      if (inline) buckets[key].push({ ...l, text: inline.rest })
      if (key === 'extras' && s) {
        const title = extraTitle(flat(l.text))
        if (!extraGroups.some((g) => g.title === title)) extraGroups.push({ title, lines: [] })
      }
      continue
    }
    if (current !== 'head') (buckets[current] ??= []).push(l)
    if (current === 'extras' && extraGroups.length) {
      const t = flat(l.text)
      const last = extraGroups[extraGroups.length - 1]
      if (t) last.lines.push(t)
    }
  }

  data.summary = (buckets.summary ?? []).map((l) => flat(l.text)).filter(Boolean).join(' ')
  // Many resumes put the summary straight under the name and contact lines, with no heading
  if (!data.summary) {
    const contact = new Set([data.basics.name, data.basics.headline].filter(Boolean))
    data.summary = head.map((l) => flat(l.text)).filter((t) => !contact.has(t) && isProse(t)).join(' ')
  }
  // Links under "Work Samples" / "Portfolio" fill the profile's link fields
  for (const l of buckets.links ?? []) {
    for (const u of flat(l.text).match(new RegExp(URL, 'gi')) ?? []) {
      if (EMAIL.test(u) || LINKEDIN.test(u)) continue
      if (GITHUB.test(u)) data.basics.github ||= u
      else if (!data.basics.portfolio) data.basics.portfolio = u
      else data.basics.website ||= u
    }
  }

  const parseEntries = (items: { text: string; bullet: boolean; subhead?: boolean }[]) => {
    const entries: { header: string[]; bullets: string[] }[] = []
    let cur: { header: string[]; bullets: string[] } | null = null
    for (const it of items) {
      if (!it.text) continue
      if (it.subhead && cur && cur.bullets.length > 0) continue // a label inside the role, not a new role
      if (it.bullet) {
        if (!cur) entries.push((cur = { header: [], bullets: [] }))
        cur.bullets.push(it.text)
      } else {
        if (!cur || cur.bullets.length > 0 || (DATE_RANGE.test(it.text) && cur.header.some((h) => DATE_RANGE.test(h)))) {
          entries.push((cur = { header: [], bullets: [] }))
        }
        if (cur.header.length < 4) cur.header.push(it.text)
        else cur.bullets.push(it.text)
      }
    }
    return entries
  }

  for (const e of parseEntries(buckets.experience ?? [])) {
    if (e.header.length === 0 && e.bullets.length === 0) continue
    data.experience.push({ id: id('x'), bullets: e.bullets, ...splitHeader(e.header, now) })
  }
  for (const e of parseEntries(buckets.projects ?? [])) {
    const h = e.header[0] ?? ''
    const [name, ...tag] = flat(h).split(/\s+[|–—-]\s+/)
    data.projects.push({ id: id('p'), name: name ?? '', tag: tag.join(' | '), link: '', bullets: e.bullets })
  }
  for (const e of parseEntries(buckets.education ?? [])) {
    const dm = e.header.join(' ').match(DATE_RANGE)
    const yr = e.header.join(' ').match(SINGLE_YEAR)
    const hdr = e.header.filter((h) => !DATE_RANGE.test(h) || h.replace(DATE_RANGE, '').trim())
    const { school, degree } = schoolAndDegree(hdr.map((h) => flat(h)))
    data.education.push({
      id: id('e'),
      school,
      degree,
      location: '',
      start: dm?.[1] ?? '',
      end: dm?.[2] ?? yr?.[0] ?? '',
      details: e.bullets.join('; '),
    })
  }
  for (const l0 of buckets.skills ?? []) {
    const l = { ...l0, text: flat(l0.text) }
    if (!l.text) continue
    const m = l.text.match(/^([A-Za-z &/+]{2,32}):\s*(.+)$/)
    data.skills.push({ id: id('s'), label: m ? m[1].trim() : 'Skills', items: m ? m[2].trim() : l.text })
  }
  if (data.skills.length > 1 && data.skills.every((s) => s.label === 'Skills')) {
    data.skills = [{ id: id('s'), label: 'Skills', items: data.skills.map((s) => s.items).join(', ') }]
  }
  if (extraGroups.some((g) => g.lines.length)) {
    for (const g of extraGroups) if (g.lines.length) data.extras.push({ id: id('o'), title: g.title, items: g.lines })
  } else if (buckets.extras?.length) {
    data.extras.push({ id: id('o'), title: 'Additional', items: buckets.extras.map((l) => flat(l.text)).filter(Boolean) })
  }

  // Detect ATS layout & PII artifacts
  const weirdChars = (rawText.match(/[\ue000-\uf8ff\ufffd]/g) ?? []).length
  const spacedLetters = (rawText.match(/\b(?:[A-Za-z] ){5,}[A-Za-z]\b/g) ?? []).length
  const pipeCount = (joinedPlain.match(/\|/g) ?? []).length
  const multiTabLines = lines.filter((l) => l.tabCount >= 2 && !DATE_RANGE.test(l.text)).length
  const multiColumnSuspected = multiTabLines >= 4 || (pipeCount > 14 && lines.length > 10)
  const piiWarnings = PII_PATTERNS.filter((p) => p.pattern.test(joinedPlain)).map((p) => p.label)

  const titlesText = data.experience.map((e) => e.title).join(' ')
  const hasFullPmTitle = /\bproduct\s+manager\b/i.test(titlesText)
  const hasBarePm = /\b(sr\.?\s+)?pm\b/i.test(titlesText)
  const rawAbbreviationsOnlyPm = hasBarePm && !hasFullPmTitle

  const artifacts: ParseArtifacts = {
    weirdChars,
    spacedLetters,
    pipeCount,
    multiColumnSuspected,
    piiWarnings,
    rawAbbreviationsOnlyPm,
  }

  return { data, lines: plain, sectionsFound, wordCount, artifacts }
}
