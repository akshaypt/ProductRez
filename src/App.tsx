import { lazy, Suspense, useEffect, useLayoutEffect, useRef } from 'react'
import { BrowserRouter, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import { AppProvider } from './state/app'
import { Shell } from './components/Shell'
import Landing, { Report } from './pages/Landing'
import { installPointerFx } from './lib/motion'
import { Privacy, Terms } from './pages/Legal'
import NotFound from './pages/NotFound'
import { UpdateBanner } from './components/UpdateBanner'
import { PageLoader } from './components/Loader'
import { prerenderDone } from './lib/prerender'

const Score = lazy(() => import('./pages/Score'))
const Writer = lazy(() => import('./pages/Writer'))
const Jobs = lazy(() => import('./pages/Jobs'))
const Learn = lazy(() => import('./pages/Learn'))
const Pricing = lazy(() => import('./pages/Pricing'))
const Account = lazy(() => import('./pages/Account'))
const JobDetail = lazy(() => import('./pages/JobDetail'))
const AtsChecker = lazy(() => import('./pages/AtsChecker'))

// One canonical URL per page on the production domain, so search engines don't split a page across hosts, query strings or
// a trailing slash. Every page, each learning path included, has its own path; query strings never make a different page.
function Canonical() {
  const { pathname } = useLocation()
  useEffect(() => {
    let el = document.querySelector<HTMLLinkElement>('link[rel=canonical]')
    if (!el) { el = document.createElement('link'); el.rel = 'canonical'; document.head.appendChild(el) }
    el.href = 'https://productrez.com' + (pathname.replace(/\/+$/, '') || '/')
  }, [pathname])
  return null
}

// Old /learn?path=<id> links reach /learn/<slug> through a server redirect (vercel.json), which always keeps the query
// string. The path page ignores it; this takes it out of the address so it isn't copied or shared.
function DropOldPathParam() {
  const { pathname, search, hash } = useLocation()
  const navigate = useNavigate()
  useEffect(() => {
    if (!pathname.startsWith('/learn/')) return
    const q = new URLSearchParams(search)
    if (!q.has('path')) return
    q.delete('path')
    const rest = q.toString()
    navigate({ pathname, search: rest ? `?${rest}` : '', hash }, { replace: true })
  }, [pathname, search, hash, navigate])
  return null
}

// A prerendered public page (lib/prerender.ts) is replaced by that page once it has drawn itself. If the app goes somewhere
// else first (a redirect, a link followed before the page loaded), the copy goes then. A copy made for another address goes
// at once: the service worker answers addresses it has no page for with a stored one.
function PrerenderSwap() {
  const { pathname } = useLocation()
  const first = useRef(pathname)
  useLayoutEffect(() => {
    const made = document.getElementById('pr-pre')?.dataset.path
    if (pathname !== first.current || (made && made !== pathname)) prerenderDone()
  }, [pathname])
  return null
}

const Fallback = () => <PageLoader full />

export default function App() {
  useEffect(() => installPointerFx(), [])
  return (
    <AppProvider>
      <BrowserRouter>
        <Canonical />
        <PrerenderSwap />
        <DropOldPathParam />
        <Suspense fallback={<Fallback />}>
          <Routes>
            <Route path="/" element={<Landing />} />
            <Route path="/report" element={<Report />} />
            <Route path="/privacy" element={<Privacy />} />
            <Route path="/terms" element={<Terms />} />
            {/* its own boundary: while the page loads, its prerendered copy stays on screen instead of a loader */}
            <Route path="/ats-resume-checker" element={<Suspense fallback={null}><AtsChecker /></Suspense>} />
            <Route element={<Shell />}>
              <Route path="/score" element={<Score />} />
              <Route path="/writer" element={<Writer />} />
              <Route path="/jobs" element={<Jobs />} />
              <Route path="/jobs/:id" element={<JobDetail />} />
              <Route path="/learn" element={<Learn />} />
              <Route path="/learn/:slug" element={<Learn />} />
              <Route path="/pricing" element={<Pricing />} />
              <Route path="/account" element={<Account />} />
            </Route>
            <Route path="*" element={<NotFound />} />
          </Routes>
        </Suspense>
      </BrowserRouter>
      <UpdateBanner />
    </AppProvider>
  )
}
