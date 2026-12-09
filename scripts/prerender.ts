// Runs after `vite build`: writes a static HTML file for each public page (see src/seo/static.tsx), plus sitemap.xml and
// llms.txt, so crawlers that don't run JavaScript can read the site. The app itself is unchanged: every other route is served
// the untouched app shell (app.html, via vercel.json), and React replaces the static content as soon as it starts.
//
// Two kinds of page:
//  - live pages (home, the PM Library, its learning paths, the ATS checker, the 404 page) carry the real page, rendered from
//    the app's own components into #pr-pre, outside the app's #root. It shows at once, before any JavaScript, and the app
//    removes it in the same frame as it draws the page itself (src/lib/prerender.ts). This is what makes them fast on phones.
//  - the rest (privacy, terms) carry a plain version inside #root, hidden unless the app fails to load.
//
// 404.html is what Vercel serves, with a 404 status, for any address it has no file or rewrite for.

import { mkdirSync, readFileSync, readdirSync, writeFileSync, rmSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { pathToFileURL } from 'node:url'

const DIST = 'dist'
const SSR = '.ssr'

type StaticPage = { path: string; file: string; title: string; description: string; jsonLd: object[]; body: string; live?: { module?: string }; index?: false }
const mod = await import(pathToFileURL(join(process.cwd(), SSR, 'static.js')).href) as { staticPages(): StaticPage[]; ORIGIN: string }
const { ORIGIN } = mod
const pages = mod.staticPages()

const shell = readFileSync(join(DIST, 'index.html'), 'utf8')
if (!shell.includes('<div id="root"></div>')) throw new Error('prerender: dist/index.html has no empty #root; was it already prerendered?')
// The theme script goes right after this tag (see LIVE_SCRIPT); without it a live page would flash the wrong theme.
if (!shell.includes('<meta charset="UTF-8" />')) throw new Error('prerender: dist/index.html has no <meta charset="UTF-8" /> to put the theme script after')

// The plain app shell for the app's own addresses (vercel.json), written by the build itself (vite.config.ts) so that the
// service worker can store it too.
const app = readFileSync(join(DIST, 'app.html'), 'utf8')
if (!app.includes('<div id="root"></div>') || !app.includes('<meta name="robots" content="noindex" />')) throw new Error('prerender: dist/app.html is not the plain app shell marked noindex')

// Each page's address must reach its file through vercel.json, or the page would be built and never served. And nothing may
// answer every address: unknown ones must fall through to 404.html.
const vercel = JSON.parse(readFileSync('vercel.json', 'utf8')) as { rewrites: { source: string; destination: string }[] }
for (const p of pages) {
  if (p.path !== '/' && p.index !== false && !vercel.rewrites.some((r) => r.source === p.path && r.destination === `/${p.file}`)) throw new Error(`prerender: vercel.json has no rewrite from ${p.path} to /${p.file}`)
}
const wide = vercel.rewrites.find((r) => r.destination.startsWith('/') && /[(*]/.test(r.source))
if (wide) throw new Error(`prerender: vercel.json rewrites a pattern (${wide.source}) to ${wide.destination}, so unknown addresses would never get the 404 page`)
if (new Set(pages.map((p) => p.path)).size !== pages.length) throw new Error('prerender: two static pages share a path')

// What each live page's own code needs (Vite's manifest): preloaded with the page, so the app takes over sooner, and its
// styles are linked so the page is drawn right the first time even if they stop being part of the main stylesheet.
type Chunk = { file: string; css?: string[]; imports?: string[]; isEntry?: boolean }
const manifest = JSON.parse(readFileSync(join(DIST, '.vite', 'manifest.json'), 'utf8')) as Record<string, Chunk>
function chunkFiles(src: string): { js: string[]; css: string[] } {
  const js = new Set<string>()
  const css = new Set<string>()
  const walk = (key: string) => {
    const c = manifest[key]
    if (!c) throw new Error(`prerender: ${key} is not in the build manifest`)
    if (c.isEntry || js.has(c.file)) return
    js.add(c.file)
    c.css?.forEach((f) => css.add(f))
    c.imports?.forEach(walk)
  }
  walk(src)
  return { js: [...js], css: [...css] }
}
// The fonts a live page draws its first screen with: Geist for the text, Inter for the headings (the app's heading style).
// Preloaded so they arrive with the stylesheet instead of after it, and the headings don't redraw late.
const fonts = ['geist', 'inter'].map((name) => {
  const f = readdirSync(join(DIST, 'assets')).find((x) => new RegExp(`^${name}-latin-wght-normal-.*\\.woff2$`).test(x))
  if (!f) throw new Error(`prerender: the ${name} font file is missing from dist/assets`)
  return f
})

// Runs before any stylesheet, so the page is drawn once, in the right colours: the marketing pages' theme as useTheme picks
// it (a saved choice, else the system's), and no copy for anyone with a saved sign-in (as hasStoredSession in src/lib/util.ts
// decides), since the app has its own version of these pages for them. It also picks the currency the home page shows,
// from the time zone as guessCountry in src/lib/geo.ts does; the copy carries both (.pr-usd, .pr-inr).
const LIVE_SCRIPT = `<script>(function(){var d=document.documentElement,t=null,s=false,z='';try{t=localStorage.getItem('productrez_theme');for(var i=0;i<localStorage.length&&!s;i++){var k=localStorage.key(i)||'';s=k==='pr.demo.user'||/^sb-.+-auth-token$/.test(k)}}catch(e){}if(t!=='dark'&&t!=='light')t=window.matchMedia&&matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light';d.setAttribute('data-lp-theme',t);try{z=Intl.DateTimeFormat().resolvedOptions().timeZone}catch(e){}if(z==='Asia/Kolkata'||z==='Asia/Calcutta')d.setAttribute('data-pr-cur','INR');if(s||/(^|[#&])(access_token|refresh_token|error_description)=/.test(location.hash)||/[?&](code|error_description)=/.test(location.search))d.setAttribute('data-pr-session','')})()</script>`
const LIVE_STYLE = '<style>[data-pr-session] #pr-pre{display:none}[data-pr-cur=INR] #pr-pre .pr-usd,html:not([data-pr-cur=INR]) #pr-pre .pr-inr{display:none!important}</style>'

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const ld = (o: object) => `<script type="application/ld+json">${JSON.stringify(o).replace(/</g, '\\u003c')}</script>`

// Hidden while the app starts (React replaces it within a moment), shown after 3 s only if the app failed to load,
// so a broken script still leaves a readable page. Crawlers read the HTML either way.
const STYLE = '<style>#root>.pr-static{visibility:hidden;animation:pr-static-show 0s 3s forwards;max-width:760px;margin:0 auto;padding:24px 16px;font:16px/1.6 system-ui,-apple-system,sans-serif;color:#e8e8ea;background:#0e0f12}#root>.pr-static a{color:#9ab4ff}[data-theme=light] #root>.pr-static{color:#16171a;background:#fff}[data-theme=light] #root>.pr-static a{color:#2448c8}@keyframes pr-static-show{to{visibility:visible}}</style>'

function setMeta(html: string, attr: 'name' | 'property', key: string, value: string) {
  const re = new RegExp(`<meta ${attr}="${key}" content="[^"]*" />`)
  const tag = `<meta ${attr}="${key}" content="${esc(value)}" />`
  if (!re.test(html)) throw new Error(`prerender: index.html is missing <meta ${attr}="${key}">`)
  return html.replace(re, tag)
}

for (const p of pages) {
  const url = ORIGIN + (p.path === '/' ? '/' : p.path)
  let out = shell.replace(/<title>[^<]*<\/title>/, `<title>${esc(p.title)}</title>`)
  if (p.description.length < 50 || p.description.length > 160) throw new Error(`prerender: ${p.path} description is ${p.description.length} characters; keep it 50-160 for search engines`)
  out = setMeta(out, 'name', 'description', p.description)
  out = setMeta(out, 'property', 'og:title', p.title)
  out = setMeta(out, 'property', 'og:description', p.description)
  out = setMeta(out, 'name', 'twitter:title', p.title)
  out = setMeta(out, 'name', 'twitter:description', p.description)
  const head = p.index === false
    ? ['<meta name="robots" content="noindex" />']
    : [`<link rel="canonical" href="${url}" />`, `<meta property="og:url" content="${url}" />`, ...p.jsonLd.map(ld)]
  if (p.live) {
    const { js, css } = p.live.module ? chunkFiles(p.live.module) : { js: [], css: [] }
    for (const f of fonts) head.push(`<link rel="preload" href="/assets/${f}" as="font" type="font/woff2" crossorigin />`)
    for (const f of css) if (!shell.includes(`/${f}`)) head.push(`<link rel="stylesheet" crossorigin href="/${f}" />`)
    for (const f of js) if (!shell.includes(`/${f}`)) head.push(`<link rel="modulepreload" crossorigin href="/${f}" />`)
    head.push(LIVE_STYLE)
    out = out.replace('<meta charset="UTF-8" />', `<meta charset="UTF-8" />\n    ${LIVE_SCRIPT}`)
    // data-path: the address the copy was made for (the 404 page's is any address), see PrerenderSwap in src/App.tsx
    const at = p.index === false ? '' : ` data-path="${esc(p.path)}"`
    out = out.replace('<div id="root"></div>', `<div id="pr-pre"${at}>${p.body}</div><div id="root"></div>`)
  } else {
    head.push(STYLE)
    out = out.replace('<div id="root"></div>', `<div id="root"><div class="pr-static">${p.body}</div></div>`)
  }
  out = out.replace('</head>', `    ${head.join('\n    ')}\n  </head>`)
  mkdirSync(dirname(join(DIST, p.file)), { recursive: true })
  writeFileSync(join(DIST, p.file), out)
}

const indexed = pages.filter((p) => p.index !== false)
writeFileSync(join(DIST, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${indexed.map((p) => `  <url><loc>${ORIGIN}${p.path}</loc></url>`).join('\n')}
</urlset>
`)

// llms.txt: a plain summary for AI assistants (https://llmstxt.org). Facts only; prices are shown in the app after sign-in.
const page = (path: string) => indexed.find((p) => p.path === path)!
const learn = page('/learn')
const paths = indexed.filter((p) => p.path.startsWith('/learn/'))
writeFileSync(join(DIST, 'llms.txt'), `# ProductRez

> Career tools made exclusively for product managers, from APM to Group PM: a free PM resume check, a salary and expectation check, an ATS-safe Resume Builder, Early Access PM jobs from company career pages, and a free PM Library.

ProductRez reads a product manager's resume and gives an honest teardown in about 30 seconds: a score calibrated to the target level and company type, line-by-line feedback on each bullet with concrete fixes, how the resume reads against PMs at that level, and a salary and expectation check in rupees or dollars. The resume check is free with no limit and needs no signup. The PDF or DOCX is read in the browser; the file itself is never uploaded.

ProductRez Pro adds the Resume Builder (templates, coach suggestions and a clean PDF) and Early Access Jobs (PM roles from company career pages, matched to the resume and pay band, updated twice a day). Pro is a one-time payment with no subscription and a full refund within 7 days. Prices are shown in the app after sign-in; visitors in India pay in rupees, everyone else in US dollars.

## Salary check: India and the US

The salary and expectation check has separate pay bands for India and the US, set by PM level (APM to Group PM), PM focus and company type (early-stage startup, scale-up, enterprise or big tech).

- India: total annual CTC in rupees lakhs per annum (₹ LPA), including ESOPs or RSUs where typical.
- United States: annual total compensation in US dollars (base, bonus and yearly equity vest).

Visitors in India see rupee bands by default and everyone else sees US dollar bands. Anyone can switch between ₹ and $ before running the check.

## Pages

- [Home and free resume check](${ORIGIN}/): what the check covers and how to start
- [Free ATS resume checker for product managers](${ORIGIN}/ats-resume-checker): ${page('/ats-resume-checker').description}
- [PM Library](${ORIGIN}/learn): ${learn.description}
${paths.map((p) => `  - [${p.title.replace(/ \| ProductRez$/, '')}](${ORIGIN}${p.path}): ${p.description}`).join('\n')}
- [Privacy Policy](${ORIGIN}/privacy): how resume data is handled
- [Terms of Service](${ORIGIN}/terms): plans, refunds and job listings

## Contact

- Email: contact@productrez.com
`)

rmSync(SSR, { recursive: true, force: true })
rmSync(join(DIST, '.vite'), { recursive: true, force: true }) // the manifest was only needed above; don't publish it
console.log(`prerender: wrote ${pages.map((p) => p.file).join(', ')}, sitemap.xml, llms.txt`)
