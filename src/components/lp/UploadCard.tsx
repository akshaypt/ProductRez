import { useEffect, useRef, useState, type RefObject } from 'react'
import { Link } from 'react-router-dom'
import { COMPANIES, CURRENCIES, currencyLabel, LEVELS, TRACKS } from '../../lib/g/data'
import type { Landing } from '../../lib/g/useLanding'
import { WhyPicks } from '../WhyPicks'
import { I } from './Chrome'

// The free resume check's upload box, shared by the home page and the ATS checker page: drop or pick a PDF or DOCX, check
// the target level, PM focus and company type read from it, optionally paste a job description, then review.
// `box` is the dashed box itself, so a page's "check my resume" buttons can bring it into view and nudge it.

export function UploadCard({ L, box }: { L: Landing; box: RefObject<HTMLDivElement | null> }) {
  const [menu, setMenu] = useState<string | null>(null)
  const [over, setOver] = useState(false)
  const file = useRef<HTMLInputElement>(null)

  useEffect(() => { const c = () => setMenu(null); document.addEventListener('click', c); return () => document.removeEventListener('click', c) }, [])
  useEffect(() => {
    if (!L.nudge || !box.current) return
    box.current.classList.remove('nudge'); void box.current.offsetWidth; box.current.classList.add('nudge')
  }, [L.nudge, box])
  // Once a file is in, the next step is the button: bring it on screen if the form pushed it below the fold.
  useEffect(() => {
    if (!L.loaded) return
    const t = setTimeout(() => {
      const b = box.current?.querySelector<HTMLElement>('.lp-go')
      if (b && b.getBoundingClientRect().bottom > window.innerHeight - 8) b.scrollIntoView({ block: 'nearest', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
    }, 120)
    return () => clearTimeout(t)
  }, [L.loaded, box])

  const pick = (id: 'level' | 'track' | 'company' | 'currency', label: string, opts: { label: string }[]) => {
    const val = id === 'currency' ? currencyLabel(L.picks.currency) : L.picks[id]
    const auto = id !== 'currency' && !!L.auto && !!L.picks[id] && L.auto[id] === L.picks[id]
    return (
      <div className={'lp-tile' + (menu === id ? ' open' : '') + (val ? '' : ' empty')}>
        <button type="button" aria-haspopup="listbox" aria-expanded={menu === id} aria-label={`${label}: ${val ?? 'not set'}`} onClick={(e) => { e.stopPropagation(); setMenu(menu === id ? null : id) }}>
          <span className="lp-tile-k">{label}{auto && <span className="lp-tile-auto" title="Filled in from your resume"><I n="spark" s={10} /></span>}</span>
          <span className="lp-tile-v"><span>{val ?? 'Choose'}</span><I n="down" s={14} /></span>
        </button>
        <span className={'lp-pick-menu' + (menu === id ? ' open' : '')} role="listbox" aria-label={label}>
          {opts.map((o) => (
            <button type="button" role="option" aria-selected={val === o.label} key={o.label} onClick={(e) => { e.stopPropagation(); id === 'currency' ? L.setCurrency(CURRENCIES.find((c) => c.label === o.label)!.v) : L.setPicks({ ...L.picks, [id]: o.label }); setMenu(null) }}>{o.label}{val === o.label && <I n="check" s={14} />}</button>
          ))}
        </span>
      </div>
    )
  }

  const loadedLabel = L.reading ? 'Reading your resume…' : L.loaded ? L.loaded.name : 'Get your free score'
  const loadedSub = L.reading ? 'Read in your browser' : L.loaded ? `${L.loaded.pageCount ? `${L.loaded.pageCount} page${L.loaded.pageCount > 1 ? 's' : ''} · ` : ''}Ready to score` : 'PDF or DOCX · Results in 30s'

  return (
    <>
      <div ref={box} className={'lp-upload' + (over ? ' over' : '') + (L.loaded ? ' has-file' : ' idle')}
        onDragOver={(e) => { e.preventDefault(); setOver(true) }} onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); L.onFile(e.dataTransfer.files[0]) }}>
        <svg className="lp-ants" aria-hidden="true"><rect x="1" y="1" rx="15" ry="15" /></svg>
        <input ref={file} type="file" className="sr-only" aria-label="Upload your resume" accept=".pdf,.docx,.txt,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document" onChange={(e) => { L.onFile(e.target.files?.[0]); e.target.value = '' }} />
        {L.loaded ? (
          <div className="lp-file">
            <span className="lp-file-doc" aria-hidden="true">
              <span className="lp-file-lines"><i /><i /><i /><i /></span>
              <span className="lp-file-tag">{/\.docx$/i.test(L.loaded.name) ? 'DOCX' : 'PDF'}</span>
              <span className="lp-file-ok"><I n="check" s={12} /></span>
            </span>
            <span className="lp-file-txt">
              <b title={L.loaded.name}>{L.loaded.name}</b>
              <span><i className="lp-live" aria-hidden="true" />{L.loaded.pageCount ? `${L.loaded.pageCount} page${L.loaded.pageCount > 1 ? 's' : ''} · ` : ''}Ready to score</span>
            </span>
            <button type="button" className="lp-file-swap" onClick={() => file.current?.click()} aria-label="Replace resume"><I n="refresh" s={15} /><span>Replace</span></button>
          </div>
        ) : (
          <div className="lp-drop" role="button" tabIndex={0} onClick={() => file.current?.click()} onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), file.current?.click())}>
            <span className="lp-drop-ico"><I n="upload" s={18} /></span>
            <span className="lp-drop-txt"><b>{loadedLabel}</b><span>{loadedSub}</span></span>
            <span className="lp-btn primary lp-drop-btn" aria-hidden="true"><I n="upload" s={16} />Upload resume</span>
          </div>
        )}
        {L.fileError && <p className="lp-err" role="alert">{L.fileError}</p>}
        {L.loaded && (
          <div className="lp-setup">
            <div className={'lp-setup-head' + (L.autofilled ? ' ok' : '')}>
              <span className="lp-setup-ico"><I n={L.autofilled ? 'spark' : 'check'} s={14} /></span>
              <span>{L.autofilled ? <><b>We filled this in from your resume.</b> Change anything that’s off.</> : <><b>What are you aiming for?</b> Your score is calibrated to it.</>}</span>
            </div>
            <div className="lp-tiles">
              {pick('level', 'Target level', LEVELS)}
              {pick('track', 'PM focus', TRACKS)}
              {pick('company', 'Company type', COMPANIES)}
            </div>
            <WhyPicks why={L.why} auto={L.auto} picks={L.picks} />
            <div className={'lp-jdx' + (L.jdOpen ? ' open' : '')}>
              <button type="button" className="lp-jdx-toggle" aria-expanded={L.jdOpen} onClick={() => L.setJdOpen(!L.jdOpen)}>
                <I n={L.jdOpen ? 'x' : 'plus'} s={14} />{L.jdOpen ? 'Remove job description' : <>Add a job description <span>Optional</span></>}
              </button>
              {L.jdOpen && <textarea autoFocus aria-label="Job description" placeholder="Paste the job description. We’ll show which skills it asks for that your resume doesn’t show yet." value={L.jd} onChange={(e) => L.setJd(e.target.value)} />}
            </div>
            <button type="button" className="lp-btn primary lp-go" onClick={L.review}>Review my resume<I n="arrow" s={17} /></button>
          </div>
        )}
      </div>
      <div className="lp-fine">
        <span><I n="check" s={14} />Free</span>
        <span><I n="check" s={14} />No sign-up</span>
        <span><I n="check" s={14} />Built for product managers</span>
      </div>
      {L.loaded && <p className="lp-consent">Reviewing your resume means you agree to our <Link to="/terms">Terms</Link> and <Link to="/privacy">Privacy Policy</Link>.</p>}
    </>
  )
}
