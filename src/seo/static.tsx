// Static HTML for the public pages, written into the built files by scripts/prerender.ts.
//
// The app renders in the browser, so without this every URL serves an empty <div id="root">. Search engines that don't run
// JavaScript, and the crawlers behind ChatGPT, Perplexity and Claude, would see nothing. Each public page gets its own title,
// description, canonical URL, share tags and structured data, plus a plain-HTML version of its content inside #root. React
// replaces that content on start, so people using the site see exactly what they saw before.
//
// Only real, public facts go here: no prices (they're shown only after sign-in) and no numbers we can't stand behind.

import type { ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { StaticRouter } from 'react-router'
import library from '../data/resources.json'
import { CONTACT_EMAIL } from '../data/site'
import { privacyDoc, termsDoc } from '../pages/legalDocs'
import { COMPARE, FAQ, FEATURES, PATHS } from '../components/lp/homeCopy'
import type { LegalProps } from '../components/lp/LegalFrame'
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
}

const data = library as unknown as { resources: Resource[]; paths: LearningPath[] }
const KIND: Record<string, string> = { video: 'Video', article: 'Article', newsletter: 'Newsletter', podcast: 'Podcast', book: 'Book', course: 'Course', tool: 'Tool', template: 'Template' }
const TOPICS: Record<string, string> = { start: 'Break into PM', sense: 'Product sense', discovery: 'Discovery', exec: 'Execution', strategy: 'Strategy', data: 'Data & experiments', ai: 'AI PM', tech: 'Technical', interview: 'Interviews', career: 'Career & leadership' }

const ORG = {
  '@context': 'https://schema.org',
  '@type': 'Organization',
  name: 'ProductRez',
  url: `${ORIGIN}/`,
  logo: `${ORIGIN}/icons/icon-512.png`,
  email: CONTACT_EMAIL,
}

const html = (path: string, node: ReactNode) => renderToStaticMarkup(<StaticRouter location={path}>{node}</StaticRouter>)

function Nav() {
  return (
    <nav aria-label="Site">
      <a href="/">ProductRez</a> · <a href="/learn">PM Library</a> · <a href="/privacy">Privacy</a> · <a href="/terms">Terms</a>
    </nav>
  )
}

function Foot() {
  return <footer><p>ProductRez · Built exclusively for product managers · <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a></p></footer>
}

function home(): StaticPage {
  const lede = 'See it the way PM hiring managers do, find out what your skills should pay, and apply to early PM roles before everyone else. Free, in 30 seconds.'
  // Search engines show about 155 characters; Bing flags anything over 160 (checked in scripts/prerender.ts)
  const description = 'Free PM resume checker: see your resume the way PM hiring managers do, find what your skills should pay, and apply to early product manager roles.'
  const body = html('/', (
    <>
      <Nav />
      <main>
        <header>
          <p>Built for product managers</p>
          <h1>Turn your resume into PM interviews.</h1>
          <p>{lede}</p>
          <p><a href="/">Check my resume free</a> (PDF or DOCX, results in 30 seconds)</p>
        </header>
        <section>
          <h2>Everything you need to land your next PM role.</h2>
          {FEATURES.map((f) => (
            <section key={f.id}>
              <h3>{f.name}{f.free ? ' (free)' : ''}: {f.title}</h3>
              <p>{f.body}</p>
            </section>
          ))}
        </section>
        <section>
          <h2>Made for product managers. Only product managers.</h2>
          <p>General resume tools check spelling and keywords. ProductRez checks what PM hiring managers actually look for.</p>
          <table>
            <thead><tr><th scope="col"></th><th scope="col">ProductRez</th><th scope="col">General resume tools</th></tr></thead>
            <tbody>{COMPARE.map(([k, a, g]) => <tr key={k}><th scope="row">{k}</th><td>{a}</td><td>{g}</td></tr>)}</tbody>
          </table>
        </section>
        <section>
          <h2>Learn product management from the best, free.</h2>
          <p>Videos, articles, books and podcasts picked for PMs, arranged into week-by-week learning paths. No sign-up needed. <a href="/learn">Explore the PM Library</a>.</p>
          <ul>{PATHS.map((x) => <li key={x.id}><a href={`/learn?path=${x.id}`}>{x.title}</a>: {x.blurb}</li>)}</ul>
        </section>
        <section>
          <h2>Questions</h2>
          {FAQ.map(([q, a]) => <section key={q}><h3>{q}</h3><p>{a}</p></section>)}
        </section>
        <section>
          <h2>Find out what your skills are worth.</h2>
          <p>Upload your resume and get your score and salary check in 30 seconds. Free.</p>
        </section>
      </main>
      <Foot />
    </>
  ))
  return {
    path: '/',
    file: 'index.html',
    title: 'ProductRez: the PM resume scorer, writer, jobs and learning',
    description,
    jsonLd: [
      ORG,
      { '@context': 'https://schema.org', '@type': 'WebSite', name: 'ProductRez', url: `${ORIGIN}/` },
      {
        '@context': 'https://schema.org',
        '@type': 'WebApplication',
        name: 'ProductRez',
        url: `${ORIGIN}/`,
        applicationCategory: 'BusinessApplication',
        operatingSystem: 'Any (web browser)',
        description,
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
    body,
  }
}

function learn(): StaticPage {
  const byId = new Map(data.resources.map((r) => [r.id, r]))
  const Item = ({ r }: { r: Resource }) => (
    <li>
      <a href={r.url}>{r.title}</a> · {KIND[r.kind] ?? r.kind} · {r.source}
      <br />{r.why}
    </li>
  )
  const topics = Object.entries(TOPICS).map(([id, label]) => ({ id, label, items: data.resources.filter((r) => r.topics[0] === id) })).filter((t) => t.items.length)
  const body = html('/learn', (
    <>
      <Nav />
      <main>
        <header>
          <h1>PM Library: free product management resources</h1>
          <p>{data.resources.length} hand-picked, free resources for product managers: articles, talks, podcasts and tools, each with a note on why it’s worth your time. Nothing here is paid or sponsored.</p>
        </header>
        <section>
          <h2>Learning paths</h2>
          {data.paths.map((p) => (
            <article key={p.id} id={p.id}>
              <h3>{p.title}</h3>
              <p>{p.blurb} · {p.weeks} weeks</p>
              <ol>
                {p.steps.map((s) => (
                  <li key={s.week}>
                    <b>Week {s.week}: {s.title}.</b>{' '}
                    {s.ids.map((id) => byId.get(id)).filter((r): r is Resource => !!r).map((r, i) => <span key={r.id}>{i ? ', ' : ''}<a href={r.url}>{r.title}</a></span>)}
                  </li>
                ))}
              </ol>
            </article>
          ))}
        </section>
        <section>
          <h2>All resources by topic</h2>
          {topics.map((t) => (
            <section key={t.id} id={`topic-${t.id}`}>
              <h3>{t.label}</h3>
              <ul>{t.items.map((r) => <Item key={r.id} r={r} />)}</ul>
            </section>
          ))}
        </section>
      </main>
      <Foot />
    </>
  ))
  return {
    path: '/learn',
    file: 'learn.html',
    title: 'PM Library: free product management resources | ProductRez',
    description: `${data.resources.length} free, hand-picked product management resources and ${data.paths.length} week-by-week learning paths: breaking into PM, interview prep, AI PM, data and senior PM.`,
    jsonLd: [{
      '@context': 'https://schema.org',
      '@type': 'CollectionPage',
      name: 'PM Library',
      url: `${ORIGIN}/learn`,
      isAccessibleForFree: true,
      publisher: { '@type': 'Organization', name: 'ProductRez', url: `${ORIGIN}/` },
      mainEntity: {
        '@type': 'ItemList',
        numberOfItems: data.resources.length,
        itemListElement: data.resources.map((r, i) => ({ '@type': 'ListItem', position: i + 1, name: r.title, url: r.url })),
      },
    }],
    body,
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
    learn(),
    legal('/privacy', 'privacy.html', privacyDoc, 'How ProductRez handles your resume and data, in plain language. We don’t sell your data or show you ads.'),
    legal('/terms', 'terms.html', termsDoc, 'ProductRez terms of use in plain language: free resume checks, one-time paid plans that never renew, and a 7-day full refund.'),
  ]
}
