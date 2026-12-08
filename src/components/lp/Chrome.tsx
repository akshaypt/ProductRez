import type { MouseEvent } from 'react'
import { Link } from 'react-router-dom'
import { Logo } from '../Logo'
import { CONTACT_EMAIL } from '../../data/site'
import type { Theme } from '../../lib/g/useLanding'

// The marketing site's header and footer, shared by the home page and the public PM Library so a visitor never
// drops into the signed-in app by accident.

const P: Record<string, string> = {
  check: 'M20 6 9 17l-5-5',
  upload: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12',
  file: 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6',
  down: 'M6 9l6 6 6-6',
  moon: 'M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z',
  sun: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32 1.41 1.41M2 12h2m16 0h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41',
  menu: 'M4 7h16M4 12h16M4 17h16',
  x: 'M18 6 6 18M6 6l12 12',
  search: 'M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM21 21l-4.35-4.35',
  ext: 'M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6M15 3h6v6M10 14 21 3',
  back: 'M19 12H5M12 19l-7-7 7-7',
  arrow: 'M5 12h14M12 5l7 7-7 7',
  refresh: 'M21 12a9 9 0 1 1-2.64-6.36L21 8M21 3v5h-5',
  plus: 'M12 5v14M5 12h14',
  spark: 'M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z',
}
export const I = ({ n, s = 16 }: { n: keyof typeof P; s?: number }) => (
  <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={P[n]} /></svg>
)

export const FEATURE_LINKS = [
  { id: 'score', nav: 'Resume Score', foot: 'Resume Score' },
  { id: 'pay', nav: 'Salary Check', foot: 'Salary Check' },
  { id: 'builder', nav: 'Resume Builder', foot: 'Resume Builder' },
  { id: 'jobs', nav: 'Jobs', foot: 'Early Access Jobs' },
] as const

type Go = (id: string) => (e?: MouseEvent) => void

// On the home page a feature link plays that demo in place; anywhere else it goes home and opens it there.
function FeatureLink({ id, label, go }: { id: string; label: string; go?: Go }) {
  return go ? <a href="#features" onClick={go(id)}>{label}</a> : <Link to={`/#f-${id}`}>{label}</Link>
}

// Both icons are drawn and the stylesheet shows the one for the current theme (lp.css), so the prerendered copy of a page,
// which can't know the theme, shows the same icon as the app.
function ThemeIcon({ s }: { s?: number }) {
  return <><span className="lp-ico-sun"><I n="sun" s={s} /></span><span className="lp-ico-moon"><I n="moon" s={s} /></span></>
}

export function MkNav({ theme, toggleTheme, go, onSignIn, current }: { theme: Theme; toggleTheme: () => void; go?: Go; onSignIn: () => void; current?: 'library' }) {
  return (
    <header className="lp-nav">
      <div className="lp-wrap lp-nav-in">
        <Link to="/" className="brand" aria-label="ProductRez home"><Logo size={28} /></Link>
        <nav className="lp-nav-links" aria-label="Primary">
          {FEATURE_LINKS.map((f) => <FeatureLink key={f.id} id={f.id} label={f.nav} go={go} />)}
          <Link to="/learn" aria-current={current === 'library' ? 'page' : undefined}>PM Library</Link>
        </nav>
        <div className="lp-nav-end">
          <button type="button" className="lp-icon-btn hide-sm" onClick={toggleTheme} aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}><ThemeIcon /></button>
          <button type="button" className="lp-btn dark sm lp-signin" onClick={onSignIn}>Sign in</button>
        </div>
      </div>
    </header>
  )
}

export function MkFoot({ theme, toggleTheme, go }: { theme: Theme; toggleTheme: () => void; go?: Go }) {
  return (
    <footer className="lp-foot">
      <div className="lp-wrap">
        <div className="lp-foot-top">
          <div className="lp-foot-brand"><Logo size={26} /><p>Resume, salary and job tools built only for product managers.</p></div>
          <nav className="lp-foot-links" aria-label="Product">
            {FEATURE_LINKS.map((f) => <FeatureLink key={f.id} id={f.id} label={f.foot} go={go} />)}
            <Link to="/ats-resume-checker">ATS Resume Checker</Link>
            <Link to="/learn">PM Library</Link>
          </nav>
        </div>
        <div className="lp-foot-base">
          <span>© {new Date().getFullYear()} ProductRez</span>
          <nav aria-label="Company">
            <a href={`mailto:${CONTACT_EMAIL}`}>Contact</a>
            <Link to="/privacy">Privacy</Link>
            <Link to="/terms">Terms</Link>
            <button type="button" className="lp-foot-theme" onClick={toggleTheme} aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}><ThemeIcon s={15} /></button>
          </nav>
        </div>
      </div>
    </footer>
  )
}
