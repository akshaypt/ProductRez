// Turns the free-text location of a role ("Bengaluru, Karnataka", "New York - Remote; Austin - Remote", "IN - Bengaluru, India") into city names,
// so the Jobs page can filter by city. Countries, regions and "Remote" alone are not cities.

const ALIASES: Record<string, string> = {
  bangalore: 'Bengaluru', bengaluru: 'Bengaluru', gurgaon: 'Gurugram', gurugram: 'Gurugram', 'new delhi': 'Delhi', delhi: 'Delhi', 'delhi ncr': 'Delhi', 'ncr': 'Delhi',
  bombay: 'Mumbai', mumbai: 'Mumbai', 'navi mumbai': 'Mumbai', calcutta: 'Kolkata', madras: 'Chennai', nyc: 'New York', 'new york city': 'New York',
  sf: 'San Francisco', 'san francisco bay area': 'San Francisco', 'bay area': 'San Francisco', 'washington dc': 'Washington DC', 'washington, dc': 'Washington DC',
}
// Big job cities, so that "Greater Hyderabad Area", "Bangalore Urban district" or "Mumbai Metropolitan Region" count as the city itself.
const KNOWN = new Set(['hyderabad', 'pune', 'chennai', 'noida', 'kolkata', 'ahmedabad', 'kochi', 'jaipur', 'chandigarh', 'indore', 'coimbatore', 'new york',
  'san francisco', 'seattle', 'austin', 'boston', 'chicago', 'los angeles', 'san jose', 'santa clara', 'denver', 'atlanta', 'dallas', 'houston', 'london', 'toronto'])
const WRAP = /^greater\s+|\s+(metropolitan region|metropolitan area|metro area|area|region|urban|rural|district|division|campus|east|west|north|south|central)$/
function canonical(key: string): string | null {
  let k = key
  for (let i = 0; i < 4; i++) {
    if (ALIASES[k]) return ALIASES[k]
    if (KNOWN.has(k)) return title(k)
    const next = k.replace(WRAP, '').trim()
    if (next === k || !next) return null
    k = next
  }
  return null
}
const NOT_A_CITY = /^(remote|hybrid|on-?site|india|united states( of america)?|usa|us|u\.s\.a?\.?|worldwide|anywhere|global|americas|north america|emea|apac|europe|asia|latam|karnataka|maharashtra|telangana|tamil nadu|haryana|uttar pradesh|california|texas|new york state|washington|massachusetts|illinois|georgia|virginia|colorado|florida|north carolina|delaware|pennsylvania|multiple locations?|\d+ locations?|various|headquarters|hq|office|corporate office)$/i

const title = (s: string) => s.replace(/\b\w/g, (c) => c.toUpperCase())

export function citiesOf(location: string): string[] {
  if (!location) return []
  const out: string[] = []
  for (let part of location.split(/;|\||\n/)) {
    part = part
      .replace(/\(.*?\)/g, ' ') // "(Remote)", "(Hybrid)"
      .replace(/^\s*[A-Z]{2}\s*[-–:]\s*/, '') // a country or state code in front: "IN - Bengaluru", "IL - Chicago"
      .replace(/\s+[-–]\s*(remote|hybrid|on-?site)\b.*$/i, '') // "New York - Remote"
      .replace(/\bremote\b[,:\s-]*/gi, ' ')
      .trim()
    if (!part || /\b(or|the|and)\b/i.test(part) && part.split(/\s+/).length > 3) continue // "India or the US"
    // "Texas - Austin", "USA - Illinois - Chicago": the place is the last piece
    part = part.split(/\s+[-–]\s+/).pop()!.trim()
    // "Bengaluru, Karnataka" -> "Bengaluru"; "US, CA, Santa Clara" or "India, Hyderabad, Telangana" -> the first piece that is not a country, state or code
    const pieces = part.split(',').map((x) => x.trim().replace(/\s+/g, ' ')).filter(Boolean)
    const city = pieces.find((x) => !NOT_A_CITY.test(x) && !/^[A-Za-z]{1,3}$/.test(x)) ?? pieces[0] ?? ''
    // not a city: empty, too long, has digits, a country/region word, a bare 2-3 letter code (GB, IL, USA), or "US Only"-style text
    if (!city || city.length > 26 || /\d/.test(city) || NOT_A_CITY.test(city) || /\bonly\b/i.test(city) || (/^[A-Za-z]{1,3}$/.test(city) && city === city.toUpperCase())) continue
    const key = city.toLowerCase()
    // keep the spelling as written ('McLean') unless it is all lower or all upper case
    const name = canonical(key) ?? (city === city.toLowerCase() || city === city.toUpperCase() ? title(key) : city)
    if (!out.includes(name)) out.push(name)
  }
  return out
}
