import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import '@fontsource-variable/inter'
import '../../styles/gd.css'
import '../../styles/gm.css'
import '../../styles/g.css'
import '../../styles/lp.css'
import library from '../../data/resources.json'
import type { LearningPath, Resource, ResourceKind } from '../../lib/types'
import { useMedia, useTheme } from '../../lib/g/useLanding'
import { track, trackOnce } from '../../lib/analytics'
import { GAuth } from '../g/shared'
import { I, MkFoot, MkNav } from './Chrome'

// The PM Library for visitors: the same content as the in-app library, in the marketing site's frame, so browsing it never
// drops someone into the signed-in app. Signing in keeps them on /learn, where the app's version adds progress and bookmarks.

const KIND: Record<ResourceKind, string> = { video: 'Video', article: 'Article', newsletter: 'Newsletter', podcast: 'Podcast', book: 'Book', course: 'Course', tool: 'Tool', template: 'Template' }
const TOPICS: Record<string, string> = { start: 'Break into PM', sense: 'Product sense', discovery: 'Discovery', exec: 'Execution', strategy: 'Strategy', data: 'Data & experiments', ai: 'AI PM', tech: 'Technical', interview: 'Interviews', career: 'Career & leadership' }
const LEVEL: Record<string, string> = { beginner: 'Beginner', intermediate: 'Intermediate', advanced: 'Advanced' }
const mins = (m?: number | null) => (!m ? '' : m >= 60 ? `${Math.round(m / 6) / 10} h` : `${m} min`)

export default function LibraryPublic() {
  const [theme, toggleTheme] = useTheme()
  const mobile = useMedia('(max-width: 720px)')
  const data = library as unknown as { resources: Resource[]; paths: LearningPath[] }
  const [params, setParams] = useSearchParams()
  const pathId = params.get('path')
  const path = data.paths.find((p) => p.id === pathId)
  const [topic, setTopic] = useState('all')
  const [kind, setKind] = useState<'all' | ResourceKind>('all')
  const [level, setLevel] = useState('all')
  const [q, setQ] = useState('')
  const [authOpen, setAuthOpen] = useState(false)
  const byId = useMemo(() => new Map(data.resources.map((r) => [r.id, r])), [data])

  useEffect(() => { trackOnce('learn_viewed', 'learn_viewed', { resources: data.resources.length, paths: data.paths.length }) }, [data])
  useEffect(() => {
    document.title = path ? `${path.title} | PM Library | ProductRez` : 'PM Library: free product management resources | ProductRez'
    window.scrollTo(0, 0)
  }, [path])
  useEffect(() => {
    const prev = document.body.style.background
    document.body.style.background = theme === 'dark' ? '#0e0f12' : '#ffffff'
    return () => { document.body.style.background = prev }
  }, [theme])

  const openPath = (id: string | null) => { if (id) track('learn_path_opened', { path_id: id }); setParams(id ? { path: id } : {}) }
  const opened = (r: Resource) => track('learn_resource_opened', { resource_id: r.id, kind: r.kind, source: pathId ? `public_path:${pathId}` : 'public_library' })
  const filt = (filter: string, value: string) => track('learn_filtered', { filter, value })
  const signIn = (source: string) => { track('auth_opened', { source: `library_${source}` }); setAuthOpen(true) }
  const list = data.resources.filter((r) => (topic === 'all' || r.topics.includes(topic)) && (kind === 'all' || r.kind === kind) && (level === 'all' || r.level === level) && (!q || `${r.title} ${r.source} ${r.why}`.toLowerCase().includes(q.toLowerCase())))

  const Row = ({ r }: { r: Resource }) => (
    <a className="lpl-row" href={r.url} target="_blank" rel="noopener noreferrer" onClick={() => opened(r)}>
      <div className="lpl-row-main">
        <div className="lpl-meta"><span className="lpl-kind">{KIND[r.kind]}</span><span>{r.source}</span>{r.minutes ? <span>{mins(r.minutes)}</span> : null}<span>{LEVEL[r.level] ?? r.level}</span></div>
        <h3>{r.title}</h3>
        <p>{r.why}</p>
      </div>
      <span className="lpl-open" aria-hidden="true"><I n="ext" s={16} /></span>
    </a>
  )

  return (
    <div className="lp" data-theme={theme}>
      <a href="#main" className="sr-only">Skip to content</a>
      <MkNav theme={theme} toggleTheme={toggleTheme} current="library" onSignIn={() => signIn('nav')} />
      <main id="main">
        {path ? (
          <section className="lpl-hero">
            <div className="lp-wrap">
              <button type="button" className="lpl-back" onClick={() => openPath(null)}><I n="back" s={15} />PM Library</button>
              <span className="lpl-eyebrow">Guided path · {path.weeks} weeks · Free</span>
              <h1>{path.title}</h1>
              <p className="lede">{path.blurb}</p>
              <div className="lpl-weeks">
                {path.steps.map((s) => (
                  <div className="lpl-week" key={s.week}>
                    <div className="lpl-week-head"><span>{path.weeks > 2 ? `Week ${s.week}` : `Part ${s.week}`}</span><h2>{s.title}</h2></div>
                    <div className="lpl-list">{s.ids.map((id) => byId.get(id)).filter((r): r is Resource => !!r).map((r) => <Row key={r.id} r={r} />)}</div>
                  </div>
                ))}
              </div>
              <div className="lpl-save">
                <div><b>Track this path</b><span>Sign in to tick off each resource and pick up where you left off.</span></div>
                <button type="button" className="lp-btn quiet" onClick={() => signIn('path')}>Sign in, free</button>
              </div>
            </div>
          </section>
        ) : (
          <>
            <section className="lpl-hero">
              <div className="lp-wrap">
                <span className="lpl-eyebrow">PM Library · Free, no sign-up</span>
                <h1>Learn product management from the best.</h1>
                <p className="lede">{data.resources.length} hand-picked videos, articles, books and tools, plus guided paths so you always know what to study next.</p>
              </div>
            </section>
            <section className="lpl-sec">
              <div className="lp-wrap">
                <h2 className="lpl-h2">Guided paths</h2>
                <div className="lpl-paths">
                  {data.paths.map((p) => (
                    <Link key={p.id} to={`/learn?path=${p.id}`} className="lp-path" onClick={() => track('learn_path_opened', { path_id: p.id })}>
                      <span className="wk">{p.weeks} weeks · {p.steps.reduce((n, s) => n + s.ids.length, 0)} resources</span>
                      <h3>{p.title}</h3>
                      <p>{p.blurb}</p>
                    </Link>
                  ))}
                </div>
              </div>
            </section>
            <section className="lpl-sec">
              <div className="lp-wrap">
                <h2 className="lpl-h2">All resources <span>{list.length}</span></h2>
                <div className="lpl-filters">
                  <label className="lpl-search"><I n="search" s={16} /><input value={q} onChange={(e) => setQ(e.target.value)} onBlur={() => { if (q.trim()) filt('search', 'used') }} placeholder="Search the library" aria-label="Search the library" /></label>
                  <select value={kind} onChange={(e) => { filt('kind', e.target.value); setKind(e.target.value as 'all' | ResourceKind) }} aria-label="Type"><option value="all">All types</option>{Object.entries(KIND).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
                  <select value={level} onChange={(e) => { filt('level', e.target.value); setLevel(e.target.value) }} aria-label="Level"><option value="all">All levels</option>{Object.entries(LEVEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
                </div>
                <div className="lpl-topics" role="group" aria-label="Topic">
                  {['all', ...Object.keys(TOPICS)].map((t) => <button type="button" key={t} aria-pressed={topic === t} onClick={() => { filt('topic', t); setTopic(t) }}>{t === 'all' ? 'All topics' : TOPICS[t]}</button>)}
                </div>
                <div className="lpl-list">
                  {list.length ? list.map((r) => <Row key={r.id} r={r} />) : <p className="lpl-empty">Nothing matches. Try clearing a filter.</p>}
                </div>
              </div>
            </section>
          </>
        )}
        <section className="lp-close">
          <div className="lp-wrap lp-close-in">
            <div><h2>Know where your resume stands.</h2><p>Get your resume score and salary check in 30 seconds. Free.</p></div>
            <Link to="/#top" className="lp-btn primary" onClick={() => track('landing_cta_clicked', { cta: 'check_resume', placement: 'library' })}>Get your free score</Link>
          </div>
        </section>
      </main>
      <MkFoot theme={theme} toggleTheme={toggleTheme} />
      <div className={(mobile ? 'gm' : 'gd') + ' lp-layer'} data-theme={theme}>
        <GAuth theme={theme} open={authOpen} title="Sign in to ProductRez" onClose={() => setAuthOpen(false)} onDone={() => setAuthOpen(false)} />
      </div>
    </div>
  )
}
