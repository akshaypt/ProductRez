import { Link } from 'react-router-dom'
import { AuthModal } from './AuthModal'
import { Logo } from './Logo'
import { useEffect } from 'react'
import { useSmoothScroll } from '../lib/motion'
import { CONTACT_EMAIL } from '../data/site'
import { useApp } from '../state/app'

/**
 * Signed out: the landing page's links, so Privacy/Terms/How scoring works don't feel like a different site.
 * Signed in: the app's own sections, so nothing on these pages leads back to the marketing site.
 */
function LegalNav() {
  const { user } = useApp()
  if (user) return (
    <header className="lg-nav">
      <div className="lg-wrap lg-nav-in">
        <Link to="/score" aria-label="ProductRez" className="lg-brand"><Logo /></Link>
        <nav className="lg-links" aria-label="Primary">
          <Link to="/score">Resume Score</Link>
          <Link to="/writer">Writer</Link>
          <Link to="/jobs">Jobs</Link>
          <Link to="/learn">Learn</Link>
        </nav>
        <Link className="btn ghost lg-cta" to="/account">Account</Link>
      </div>
    </header>
  )
  return (
    <header className="lg-nav">
      <div className="lg-wrap lg-nav-in">
        <Link to="/" aria-label="ProductRez home" className="lg-brand"><Logo /></Link>
        <nav className="lg-links" aria-label="Primary">
          <a href="/#preview">How It Works</a>
          <a href="/#jobs">Early Access Jobs</a>
          <a href="/#rewriter">The Writer</a>
        </nav>
        <Link className="btn lg-cta" to="/">Check My Resume</Link>
      </div>
    </header>
  )
}

function LegalFooter() {
  return (
    <footer className="lg-foot">
      <div className="lg-wrap lg-foot-in">
        <span>ProductRez · Built exclusively for Product Managers</span>
        <nav className="lg-foot-links" aria-label="Footer">
          <Link to="/methodology">How scoring works</Link>
          <a href={`mailto:${CONTACT_EMAIL}`}>Contact</a>
          <Link to="/privacy">Privacy</Link>
          <Link to="/terms">Terms</Link>
        </nav>
      </div>
    </footer>
  )
}

export function LegalPage({ children, title }: { children: React.ReactNode; title: string }) {
  useSmoothScroll(true)
  useEffect(() => { window.scrollTo(0, 0); document.title = `${title} | ProductRez`; return () => { document.title = 'ProductRez: the PM resume scorer, writer, jobs and learning' } }, [title])
  return (
    <div className="rz">
      <LegalNav />
      <section className="rz-sec dark" style={{ borderTop: 0 }}>
        <div className="rz-frame"><main className="rz-pad prose" style={{ margin: '0 auto' }}>{children}</main></div>
      </section>
      <LegalFooter />
      <AuthModal />
    </div>
  )
}
