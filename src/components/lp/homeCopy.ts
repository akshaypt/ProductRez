// Words shown on the marketing home page, kept apart from the page so the build can also write them into the static
// HTML that search engines and AI crawlers read (src/seo/static.tsx). Edit the home page copy here.

// The home page's title and description, for the browser tab and for search results. Google shows about 60 characters of
// a title and 155 of a description. "Resume checker" is the ATS page's term (atsCopy.ts), so the home doesn't compete with it.
export const HOME_TITLE = 'Product manager resume review and salary check | ProductRez'
export const HOME_DESCRIPTION = 'Free PM resume checker: see your resume the way PM hiring managers do, find what your skills should pay, and apply to early product manager roles.'

// Four of the library's learning paths (src/data/resources.json), copied here so the home page doesn't load the whole
// library. tests/learnPaths.test.ts checks they still match it.
export const PATHS = [
  { id: 'break-in', slug: 'breaking-into-pm', weeks: 8, title: 'Break into PM in 8 weeks', blurb: 'For aspiring PMs and career switchers. Learn the job, build proof, then apply.' },
  { id: 'interview-sprint', slug: 'pm-interview-prep', weeks: 2, title: 'PM interview crash course', blurb: 'Two weeks to a structured, confident interview performance.' },
  { id: 'ai-pm', slug: 'ai-pm', weeks: 6, title: 'Become an AI PM in 6 weeks', blurb: 'Build the fluency to speak credibly about AI products and evals.' },
  { id: 'senior-pm', slug: 'senior-pm', weeks: 6, title: 'From PM to Senior PM', blurb: 'For PMs with 2+ years who want scope, strategy and influence.' },
]
export const FAQ = [
  ['What does ProductRez check in my resume?', 'Each bullet is read the way a PM hiring manager reads it: is there an outcome, a metric, a timeframe, real ownership and product judgement? You get a score for the level you are aiming at and a ranked list of the lines that will lift it most.'],
  ['How does the salary check work?', 'Tell us the level, PM focus and company type you are aiming for, and your current pay if you like. We place it against market pay for similar PM roles (salary bands currently cover India and the US) and show where your resume says you should sit. It is a guide for your next conversation, not an offer.'],
  ['Is it free?', 'Yes. The resume score, salary check included, is free as often as you like, and you can try it without signing up. The PM Library is free too. Pro adds the Resume Builder and Early Access Jobs.'],
  ['Where do Early Access Jobs come from?', 'Straight from the career pages of more than 900 product companies. You only see roles posted in the last 3 days, and closed ones disappear on their own, so you apply while the list of applicants is still short.'],
  ['Will my resume get through applicant tracking systems?', 'Every template is single-column with real text, standard headings and no tables or graphics, which is what applicant tracking systems read reliably.'],
] as const
export const COMPARE = [
  ['What gets checked', 'Outcomes, metrics, experiments and ownership in every bullet', 'Spelling, keywords and length', 'Impact, metrics and ownership', 'Spelling and keywords'],
  ['Pay', 'Your pay against the market for your PM level and city', 'Not covered', 'Your pay vs the PM market', 'Not covered'],
  ['Jobs', 'Only PM roles, straight from company career pages', 'Every kind of role, from job boards', 'PM roles from company sites', 'Every role, from job boards'],
  ['Rewrites', 'Built around impact, using only numbers you give it', 'Generic wording that can invent claims', 'Only your real numbers', 'Can invent claims'],
] as const

export const FEATURES = [
  { id: 'score', name: 'Resume Score', free: true, title: 'See what hiring managers see.', body: 'Every bullet is checked for impact, ownership and product sense. You get a score for your target level and the exact lines to fix first.' },
  { id: 'pay', name: 'Salary Check', free: true, title: 'Find out if you’re underpaid.', body: 'Compare your pay with the market for your PM level, focus and city, and see what your skills could earn.' },
  { id: 'builder', name: 'Resume Builder', free: false, title: 'Turn tasks into results.', body: 'The bullet coach turns weak lines into measurable impact, using only the numbers you give it. Pick from 7 ATS-ready templates and download a PDF.' },
  { id: 'jobs', name: 'Early Access Jobs', free: false, title: 'Apply before the crowd.', body: 'Fresh PM roles straight from the career pages of 900+ product companies, ranked by how well they match your resume.' },
] as const
