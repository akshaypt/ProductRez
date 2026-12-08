// Static HTML for the public pages, written into the built files by scripts/prerender.ts.
//
// The app renders in the browser, so without this every URL serves an empty <div id="root">. Search engines that don't run
// JavaScript, and the crawlers behind ChatGPT, Perplexity and Claude, would see nothing. Each public page gets its own title,
// description, canonical URL, share tags and structured data, plus a plain-HTML version of its content inside #root. React
// replaces that content on start, so people using the site see exactly what they saw before.
//
// Only real, public facts go here: no prices (they're shown only after sign-in) and no numbers we can't stand behind.
//
// Pages marked `live` are rendered from the app's own components (the home page, the PM Library, its paths, the ATS checker
// and the 404 page), so the static HTML is the real page: it shows at once and the app takes over when it has loaded (see
// src/lib/prerender.ts). The others get a plain version that stays hidden unless the app fails to load.

import type { ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { StaticRouter } from 'react-router'
import library from '../data/resources.json'
import { CONTACT_EMAIL } from '../data/site'
import { privacyDoc, termsDoc } from '../pages/legalDocs'
import { FAQ, FEATURES, HOME_DESCRIPTION, HOME_TITLE } from '../components/lp/homeCopy'
import { Home } from '../components/lp/Home'
import { ATS_DESCRIPTION, ATS_FAQ, ATS_TITLE } from '../components/lp/atsCopy'
import type { LegalProps } from '../components/lp/LegalFrame'
import LibraryPublic, { LIBRARY_TITLE } from '../components/lp/LibraryPublic'
import AtsChecker from '../pages/AtsChecker'
import NotFound, { NOT_FOUND_TITLE } from '../pages/NotFound'
import { VisitorProvider } from '../state/app'
import { metaDescription, pathHref, resourceCount } from '../lib/learnPaths'
import type { LearningPath, Resource } from '../lib/types'

export const ORIGIN = 'https://productrez.com'

export type StaticPage = {
  /** URL path, e.g. "/learn". */
  path: string
  /** Output file inside dist/, e.g. "learn.html". */
  file: string
  title: string
  description: string
  jsonLd: object[]
  body: string
  /**
   * The body is the real page, rendered from the app's own components: shown at once and kept until the app has drawn the
   * page. `module` is the source file that draws it in the app when that's a separate chunk; its built files are preloaded
   * with the page. Pages in the app's main chunk (the home page) leave it out.
   */
  live?: { module?: string }
  /** false: a page for search engines to leave out (the 404 page): noindex, no canonical URL, not in the sitemap or llms.txt. */
  index?: false
}

const data = library as unknown as { resources: Resource[]; paths: LearningPath[] }

const ORG = {
  '@context': 'https://schema.org',
  '@type': 'Organization',
  name: 'ProductRez',
  url: `${ORIGIN}/`,
  logo: `${ORIGIN}/icons/icon-512.png`,
  email: CONTACT_EMAIL,
}

const html = (path: string, node: ReactNode) => renderToStaticMarkup(<StaticRouter location={path}>{node}</StaticRouter>)
/** A page rendered from the app's own components, as a visitor who hasn't signed in sees it. */
const live = (path: string, node: ReactNode) => renderToStaticMarkup(<StaticRouter location={path}><VisitorProvider>{node}</VisitorProvider></StaticRouter>)
const PUBLISHER = { '@type': 'Organization', name: 'ProductRez', url: `${ORIGIN}/` }
const crumbs = (items: [string, string][]) => ({
  '@context': 'https://schema.org',
  '@type': 'BreadcrumbList',
  itemListElement: items.map(([name, path], i) => ({ '@type': 'ListItem', position: i + 1, name, item: `${ORIGIN}${path}` })),
})

function Nav() {
  return (
    <nav aria-label="Site">
      <a href="/">ProductRez</a> · <a href="/ats-resume-checker">ATS resume checker</a> · <a href="/learn">PM Library</a> · <a href="/privacy">Privacy</a> · <a href="/terms">Terms</a>
    </nav>
  )
}

function Foot() {
  return <footer><p>ProductRez · Built exclusively for product managers · <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a></p></footer>
}

function home(): StaticPage {
  return {
    path: '/',
    file: 'index.html',
    title: HOME_TITLE,
    description: HOME_DESCRIPTION,
    jsonLd: [
      ORG,
      { '@context': 'https://schema.org', '@type': 'WebSite', name: 'ProductRez', url: `${ORIGIN}/`, inLanguage: 'en' },
      {
        '@context': 'https://schema.org',
        '@type': 'WebApplication',
        name: 'ProductRez',
        url: `${ORIGIN}/`,
        applicationCategory: 'BusinessApplication',
        operatingSystem: 'Any (web browser)',
        description: HOME_DESCRIPTION,
        audience: { '@type': 'Audience', audienceType: 'Product managers' },
        featureList: FEATURES.map((f) => `${f.name}: ${f.body}`),
        publisher: { '@type': 'Organization', name: 'ProductRez', url: `${ORIGIN}/` },
      },
      // The same questions and answers are visible on the page.
      {
        '@context': 'https://schema.org',
        '@type': 'FAQPage',
        mainEntity: FAQ.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })),
      },
    ],
    // as a visitor sees it before choosing a theme: light unless the page's script finds dark (scripts/prerender.ts)
    body: live('/', <Home prerender theme="light" toggleTheme={() => {}} mobile={false} />),
    live: {},
  }
}

function learn(): StaticPage {
  return {
    path: '/learn',
    file: 'learn.html',
    title: LIBRARY_TITLE,
    description: `${data.resources.length} free, hand-picked product management resources and ${data.paths.length} week-by-week learning paths: breaking into PM, interview prep, AI PM, data and senior PM.`,
    jsonLd: [{
      '@context': 'https://schema.org',
      '@type': 'CollectionPage',
      name: 'PM Library',
      url: `${ORIGIN}/learn`,
      isAccessibleForFree: true,
      publisher: PUBLISHER,
      hasPart: data.paths.map((p) => ({ '@type': 'CollectionPage', name: p.title, url: `${ORIGIN}${pathHref(p)}` })),
      mainEntity: {
        '@type': 'ItemList',
        numberOfItems: data.resources.length,
        itemListElement: data.resources.map((r, i) => ({ '@type': 'ListItem', position: i + 1, name: r.title, url: r.url })),
      },
    }, crumbs([['ProductRez', '/'], ['PM Library', '/learn']])],
    body: live('/learn', <LibraryPublic prerender />),
    live: { module: 'src/components/lp/LibraryPublic.tsx' },
  }
}

function learnPath(p: LearningPath): StaticPage {
  const byId = new Map(data.resources.map((r) => [r.id, r]))
  const items = p.steps.flatMap((s) => s.ids).map((id) => byId.get(id)).filter((r): r is Resource => !!r)
  const href = pathHref(p)
  return {
    path: href,
    file: `${href.slice(1)}.html`,
    title: p.metaTitle,
    description: metaDescription(p),
    jsonLd: [
      {
        '@context': 'https://schema.org',
        '@type': 'CollectionPage',
        name: p.title,
        description: metaDescription(p),
        url: `${ORIGIN}${href}`,
        isAccessibleForFree: true,
        isPartOf: { '@type': 'CollectionPage', name: 'PM Library', url: `${ORIGIN}/learn` },
        publisher: PUBLISHER,
        mainEntity: {
          '@type': 'ItemList',
          itemListOrder: 'https://schema.org/ItemListOrderAscending',
          numberOfItems: resourceCount(p),
          itemListElement: items.map((r, i) => ({ '@type': 'ListItem', position: i + 1, name: r.title, url: r.url })),
        },
      },
      crumbs([['ProductRez', '/'], ['PM Library', '/learn'], [p.title, href]]),
    ],
    body: live(href, <LibraryPublic prerender />),
    live: { module: 'src/components/lp/LibraryPublic.tsx' },
  }
}

function ats(): StaticPage {
  return {
    path: '/ats-resume-checker',
    file: 'ats-resume-checker.html',
    title: ATS_TITLE,
    description: ATS_DESCRIPTION,
    jsonLd: [
      {
        '@context': 'https://schema.org',
        '@type': 'WebApplication',
        name: 'ProductRez ATS resume checker',
        url: `${ORIGIN}/ats-resume-checker`,
        applicationCategory: 'BusinessApplication',
        operatingSystem: 'Any (web browser)',
        description: ATS_DESCRIPTION,
        isAccessibleForFree: true,
        audience: { '@type': 'Audience', audienceType: 'Product managers' },
        publisher: PUBLISHER,
      },
      // The same questions and answers are visible on the page.
      {
        '@context': 'https://schema.org',
        '@type': 'FAQPage',
        mainEntity: ATS_FAQ.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })),
      },
      crumbs([['ProductRez', '/'], ['ATS resume checker', '/ats-resume-checker']]),
    ],
    body: live('/ats-resume-checker', <AtsChecker prerender />),
    live: { module: 'src/pages/AtsChecker.tsx' },
  }
}

// Vercel answers every address it has no page for with 404.html and a 404 status (vercel.json sends only the app's own
// addresses to app.html). It's the app's 404 page, so links on it work as usual once the app has loaded.
function notFound(): StaticPage {
  return {
    path: '/404',
    file: '404.html',
    title: NOT_FOUND_TITLE,
    description: 'This page doesn’t exist. Check your PM resume for free, try the ATS resume checker or pick up a free PM learning path.',
    jsonLd: [],
    body: live('/404', <NotFound prerender />),
    live: {},
    index: false,
  }
}

function legal(path: string, file: string, doc: LegalProps, description: string): StaticPage {
  const body = html(path, (
    <>
      <Nav />
      <main>
        <article>
          <h1>{doc.title}</h1>
          {doc.intro}
          {doc.summary && <ul>{doc.summary.map((s) => <li key={s}>{s}</li>)}</ul>}
          {doc.sections.map((s) => (
            <section key={s.id} id={s.id}>
              <h2>{s.title}</h2>
              {s.body}
            </section>
          ))}
          {doc.after}
        </article>
      </main>
      <Foot />
    </>
  ))
  return { path, file, title: `${doc.title} | ProductRez`, description, jsonLd: [], body }
}

export function staticPages(): StaticPage[] {
  return [
    home(),
    ats(),
    learn(),
    ...data.paths.map(learnPath),
    legal('/privacy', 'privacy.html', privacyDoc, 'How ProductRez handles your resume and data, in plain language. We don’t sell your data or show you ads.'),
    legal('/terms', 'terms.html', termsDoc, 'ProductRez terms of use in plain language: free resume checks, one-time paid plans that never renew, and a 7-day full refund.'),
    notFound(),
  ]
}
