// Runs after `vite build`: writes a static HTML file for each public page (see src/seo/static.tsx), plus sitemap.xml and
// llms.txt, so crawlers that don't run JavaScript can read the site. The app itself is unchanged: every other route is served
// the untouched app shell (app.html, via vercel.json), and React replaces the static content as soon as it starts.

import { readFileSync, writeFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

const DIST = 'dist'
const SSR = '.ssr'

type StaticPage = { path: string; file: string; title: string; description: string; jsonLd: object[]; body: string }
const mod = await import(pathToFileURL(join(process.cwd(), SSR, 'static.js')).href) as { staticPages(): StaticPage[]; ORIGIN: string }
const { ORIGIN } = mod
const pages = mod.staticPages()

const shell = readFileSync(join(DIST, 'index.html'), 'utf8')
if (!shell.includes('<div id="root"></div>')) throw new Error('prerender: dist/index.html has no empty #root; was it already prerendered?')

// The plain app shell for every route that has no static page (the signed-in app, reports, redirects).
writeFileSync(join(DIST, 'app.html'), shell)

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
  out = out.replace('</head>', `    <link rel="canonical" href="${url}" />\n    <meta property="og:url" content="${url}" />\n    ${p.jsonLd.map(ld).join('\n    ')}\n    ${STYLE}\n  </head>`)
  out = out.replace('<div id="root"></div>', `<div id="root"><div class="pr-static">${p.body}</div></div>`)
  writeFileSync(join(DIST, p.file), out)
}

writeFileSync(join(DIST, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${pages.map((p) => `  <url><loc>${ORIGIN}${p.path}</loc></url>`).join('\n')}
</urlset>
`)

// llms.txt: a plain summary for AI assistants (https://llmstxt.org). Facts only; prices are shown in the app after sign-in.
const learn = pages.find((p) => p.path === '/learn')!
writeFileSync(join(DIST, 'llms.txt'), `# ProductRez

> Career tools made exclusively for product managers, from APM to Group PM: a free PM resume check, a salary and expectation check, an ATS-safe Resume Builder, Early Access PM jobs from company career pages, and a free PM Library.

ProductRez reads a product manager's resume and gives an honest teardown in about 30 seconds: a score calibrated to the target level and company type, line-by-line feedback on each bullet with concrete fixes, how the resume reads against PMs at that level, and a salary and expectation check in rupees or dollars. The resume check is free with no limit and needs no signup. The PDF or DOCX is read in the browser; the file itself is never uploaded.

ProductRez Pro adds the Resume Builder (templates, coach suggestions and a clean PDF) and Early Access Jobs (PM roles from company career pages, matched to the resume and pay band, updated twice a day). Pro is a one-time payment with no subscription and a full refund within 7 days. Prices are shown in the app after sign-in; visitors in India pay in rupees, everyone else in US dollars.

## Pages

- [Home and free resume check](${ORIGIN}/): what the check covers and how to start
- [PM Library](${ORIGIN}/learn): ${learn.description}
- [Privacy Policy](${ORIGIN}/privacy): how resume data is handled
- [Terms of Service](${ORIGIN}/terms): plans, refunds and job listings

## Contact

- Email: contact@productrez.com
`)

rmSync(SSR, { recursive: true, force: true })
console.log(`prerender: wrote ${pages.map((p) => p.file).join(', ')}, app.html, sitemap.xml, llms.txt`)
