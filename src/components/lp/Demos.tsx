import { useEffect, useRef, useState, type ReactNode } from 'react'

// "See it work": one short, looping product demo per feature, drawn in HTML so it stays sharp, themeable and light.
// Each demo is a pure function of `t`, the milliseconds since it started, so pausing, replaying and reduced motion are free.

const clamp = (x: number) => Math.max(0, Math.min(1, x))
/** 0 → 1 between times a and b, eased. */
const ramp = (t: number, a: number, b: number) => { const x = clamp((t - a) / (b - a)); return 1 - Math.pow(1 - x, 3) }
const typed = (s: string, t: number, a: number, b: number) => s.slice(0, Math.round(s.length * clamp((t - a) / (b - a))))
const on = (t: number, a: number) => (t >= a ? ' on' : '')

export type Money = 'INR' | 'USD'

/* ---------- Resume Score ---------- */
const BULLETS = [
  { text: 'Owned the merchant onboarding roadmap across 3 squads', flag: 'warn', tag: 'No outcome', at: 700 },
  { text: 'Launched usage-based pricing for 12,000 SMB accounts, adding $6.2M ARR', flag: 'good', tag: 'Strong', at: 1100 },
  { text: 'Wrote 40+ PRDs and ran weekly user interviews', flag: 'warn', tag: 'No impact', at: 1500 },
  { text: 'Ran 14 checkout experiments, lifting conversion 12%', flag: 'good', tag: 'Strong', at: 1900 },
]
export function ScoreDemo({ t }: { t: number }) {
  const score = Math.round(78 * ramp(t, 2000, 3400))
  const C = 2 * Math.PI * 44
  return (
    <div className="dm dm-score">
      <div className="dm-doc">
        <div className="dm-scan" style={{ top: `${ramp(t, 200, 2100) * 100}%`, opacity: t > 200 && t < 2300 ? 1 : 0 }} />
        <div className="dm-name">Alex Morgan</div>
        <div className="dm-role">Senior Product Manager</div>
        <div className="dm-h">Experience</div>
        {BULLETS.map((b) => (
          <div key={b.text} className={'dm-bullet' + (t >= b.at ? ` ${b.flag}` : '')}>
            <span>{b.text}</span>
            <em className={on(t, b.at)}>{b.tag}</em>
          </div>
        ))}
      </div>
      <div className="dm-side">
        <div className="dm-ring">
          <svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="44" className="bg" /><circle cx="50" cy="50" r="44" className="fg" strokeDasharray={C} strokeDashoffset={C * (1 - score / 100)} /></svg>
          <div><b>{score}</b><span>out of 100</span></div>
        </div>
        <div className="dm-dims">
          {[['Impact', 68], ['PM craft', 86], ['Ownership', 82], ['ATS ready', 96]].map(([n, v], i) => (
            <div key={n} className="dm-dim"><span>{n}</span><i><s className={(v as number) < 70 ? 'lo' : ''} style={{ width: `${(v as number) * ramp(t, 2200 + i * 150, 3400 + i * 150)}%` }} /></i></div>
          ))}
        </div>
        <div className="dm-fixes">
          {[['Add the outcome to your onboarding bullet', '+6', 3600], ['Show what your PRDs changed', '+4', 4000], ['Lead with the $6.2M ARR win', '+4', 4400]].map(([f, p, a]) => (
            <div key={f as string} className={'dm-fix' + on(t, a as number)}><span>{f}</span><b>{p}</b></div>
          ))}
        </div>
      </div>
    </div>
  )
}

/* ---------- Salary Check ---------- */
const PAY = {
  INR: { place: 'Senior PM · Fintech · Bengaluru', lo: '₹34L', hi: '₹57L', band: 'Market for your level: ₹44L–₹53L', you: '₹35L', fair: '₹44L', gap: 9, unit: (n: number) => `₹${n}L` },
  USD: { place: 'Senior PM · Fintech · New York', lo: '$235k', hi: '$365k', band: 'Market for your level: $290k–$345k', you: '$245k', fair: '$290k', gap: 45, unit: (n: number) => `$${n}k` },
}
export function PayDemo({ t, money }: { t: number; money: Money }) {
  const P = PAY[money]
  const band = ramp(t, 900, 2000)
  const gap = Math.round(P.gap * ramp(t, 3800, 4800))
  return (
    <div className="dm dm-pay">
      <div className="dm-pay-head"><span>Salary check</span><b>{P.place}</b></div>
      <div className="dm-rail-wrap">
        
        <div className="dm-rail" style={{ opacity: ramp(t, 100, 700) }}>
          <div className="dm-band" style={{ left: `${41 - 22 * band}%`, width: `${44 * band}%` }} />
          <div className={'dm-pin you' + on(t, 2500)} style={{ left: '4%' }}><b>You</b><span>{P.you}</span></div>
          <div className={'dm-pin fair' + on(t, 3100)} style={{ left: '43%' }}><b>Your resume</b><span>{P.fair}</span></div>
        </div>
        <div className="dm-rail-scale"><span>{P.lo}</span><span>{P.hi}</span></div>
        <div className={'dm-band-label' + on(t, 2000)}>{P.band}</div>
      </div>
      <div className={'dm-gap' + on(t, 3700)}>
        <span>You could be earning</span>
        <b>{P.unit(gap)} more a year</b>
        <p>Your resume points to the middle of the market for your level. Your current pay sits near the bottom.</p>
      </div>
    </div>
  )
}

/* ---------- Resume Builder ---------- */
const WEAK = 'Worked on merchant onboarding and redesigned KYC.'
const NOTE = 'Activation went from 38% to 61%'
const STRONG = 'Redesigned KYC after 40 customer interviews, lifting merchant activation from 38% to 61% in two quarters.'
export function BuilderDemo({ t }: { t: number }) {
  const done = t > 5700
  const score = t < 5800 ? 78 : Math.round(78 + 6 * ramp(t, 5800, 6600))
  const strong = typed(STRONG, t, 3300, 5600)
  return (
    <div className="dm dm-build">
      <div className="dm-build-top"><span>Experience · Northwind Pay</span><b className={score > 78 ? 'up' : ''}>Score {score}</b></div>
      <label className="dm-label">Bullet</label>
      <div className={'dm-input' + (t > 3200 ? ' faded' : '')}>{typed(WEAK, t, 100, 1300)}<i className={t < 1500 ? 'caret' : ''} /></div>
      <div className={'dm-coach' + on(t, 1600)}>
        <b>Bullet coach</b>
        <p>This says what you did, not what changed. What happened for merchants after the redesign?</p>
        <div className={'dm-note' + on(t, 2100)}>{typed(NOTE, t, 2100, 2900)}</div>
      </div>
      <div className={'dm-rewrite' + on(t, 3200)}>
        <span className="dm-label">Suggested rewrite</span>
        <p>{done ? <>Redesigned KYC after <mark>40 customer interviews</mark>, lifting merchant activation from <mark>38% to 61%</mark> in <mark>two quarters</mark>.</> : <>{strong}<i className="caret" /></>}</p>
        <div className={'dm-acts' + on(t, 5800)}><span className="dm-btn pri">Use this</span><span className="dm-btn">Try another</span></div>
      </div>
    </div>
  )
}

/* ---------- Early Access Jobs ---------- */
const JOBS = {
  INR: [
    ['Senior Product Manager, Payments', 'Fintech scale-up · Bengaluru · ₹42L–₹54L', 91, '2h ago'],
    ['Product Manager, AI Agents', 'Series B startup · Hybrid, Pune', 87, '5h ago'],
    ['Product Manager, Platform & API', 'B2B SaaS · Remote, India', 84, '9h ago'],
    ['Group Product Manager, Growth', 'Consumer app · Gurugram', 79, '11h ago'],
  ],
  USD: [
    ['Senior Product Manager, Payments', 'Fintech scale-up · New York · $210k–$260k', 91, '2h ago'],
    ['Product Manager, AI Agents', 'Series B startup · San Francisco', 87, '5h ago'],
    ['Product Manager, Platform & API', 'B2B SaaS · Remote, US', 84, '9h ago'],
    ['Group Product Manager, Growth', 'Consumer app · Seattle', 79, '11h ago'],
  ],
} as const
export function JobsDemo({ t, money }: { t: number; money: Money }) {
  return (
    <div className="dm dm-jobs">
      <div className="dm-jobs-head"><b>Early Access Jobs</b><span>Ranked for your resume</span></div>
      {JOBS[money].map(([role, meta, m, ago], i) => {
        const a = 300 + i * 550
        return (
          <div key={role} className={'dm-job' + on(t, a) + (i === 0 && t > 3300 ? ' top' : '')}>
            <div><div className="dm-job-role"><span className="dm-new">New</span>{role}</div><div className="dm-job-meta">{meta} · {ago}</div></div>
            <div className="dm-match"><b>{Math.round((m as number) * ramp(t, a + 150, a + 900))}%</b><span>match</span></div>
            {i === 0 && <div className={'dm-apply' + on(t, 3500)}><span className="dm-btn pri">Apply on company site</span><span className="dm-btn">Tailor my resume</span></div>}
          </div>
        )
      })}
    </div>
  )
}

/* ---------- the player ---------- */
export type Feature = { id: string; name: string; title: string; body: string; free?: boolean; length: number; render: (t: number) => React.ReactNode }

const HOLD = 2200
const reduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches

const SHORT: Record<string, string> = { score: 'Score', pay: 'Salary', builder: 'Builder', jobs: 'Jobs' }
const ico = (d: string) => <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>
const PILL_ICON: Record<string, ReactNode> = {
  score: ico('M12 3a9 9 0 1 0 9 9M12 3v4m9 5h-4M12 12l4-4'),
  pay: ico('M3 17l6-6 4 4 8-8M15 7h6v6'),
  builder: ico('M4 20h4L19 9l-4-4L4 16v4zM13.5 6.5l4 4'),
  jobs: ico('M4 8h16v11H4zM9 8V5h6v3M4 13h16'),
}

/** Plays each feature's demo in turn while the section is on screen, then moves to the next. Choosing one jumps there and the tour carries on. */
export function DemoPlayer({ features, onPick }: { features: Feature[]; onPick?: (id: string) => void }) {
  const [i, setI] = useState(0)
  const [t, setT] = useState(0)
  const [seen, setSeen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const st = useRef({ i: 0, t: 0 })
  st.current = { i, t }

  useEffect(() => {
    const el = ref.current
    if (!el || typeof IntersectionObserver === 'undefined') { setSeen(true); return }
    const io = new IntersectionObserver((es) => setSeen(es[es.length - 1].isIntersecting), { rootMargin: '-20% 0px -20% 0px' })
    io.observe(el)
    return () => io.disconnect()
  }, [])

  useEffect(() => {
    if (reduced()) { setT(features[i].length); return }
    if (!seen) return
    let raf = 0
    let last = performance.now()
    const tick = (now: number) => {
      const dt = Math.min(64, now - last); last = now
      const s = st.current
      const nt = s.t + dt
      if (nt >= features[s.i].length + HOLD) { setI((s.i + 1) % features.length); setT(0); return }
      setT(nt)
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [seen, features, i])

  useEffect(() => {
    const on = (e: Event) => { const n = features.findIndex((x) => x.id === (e as CustomEvent).detail); if (n >= 0) { setI(n); setT(0) } }
    window.addEventListener('lp-demo', on)
    return () => window.removeEventListener('lp-demo', on)
  }, [features])

  const pick = (n: number) => { setI(n); setT(reduced() ? features[n].length : 0); onPick?.(features[n].id) }
  const f = features[i]
  const progress = clamp(t / (f.length + HOLD))

  return (
    <div className="dp" ref={ref}>
      <div className="dp-list" role="tablist" aria-label="Product features">
        {features.map((x, n) => (
          <div key={x.id} className={'dp-item' + (n === i ? ' active' : '')}>
            <button type="button" role="tab" aria-selected={n === i} aria-controls="dp-panel" id={`dp-tab-${x.id}`} onClick={() => pick(n)}>
              <span className="dp-name">{x.name}{x.free && <span className="lp-tag">Free</span>}</span>
              <span className="dp-title">{x.title}</span>
            </button>
            <div className="dp-more" hidden={n !== i}><p>{x.body}</p></div>
            <span className="dp-bar"><i style={{ width: `${n === i ? progress * 100 : 0}%` }} /></span>
          </div>
        ))}
      </div>

      <div className="dp-m">
        <div className="dp-pills" role="tablist" aria-label="Product features">
          {features.map((x, n) => (
            <button key={x.id} type="button" role="tab" aria-selected={n === i} aria-label={x.name} className={n === i ? 'on' : n < i ? 'done' : ''} onClick={() => pick(n)}>
              <span className="dp-pill-ico">{PILL_ICON[x.id]}</span>
              <span className="dp-pill-txt">{SHORT[x.id] ?? x.name}</span>
              <span className="dp-pill-bar"><i style={{ width: `${n === i ? progress * 100 : n < i ? 100 : 0}%` }} /></span>
            </button>
          ))}
        </div>
        <div className="dp-m-copy" aria-live="polite">
          <span className="dp-name">{f.name}{f.free && <span className="lp-tag">Free</span>}</span>
          <h3 className="dp-title">{f.title}</h3>
          <p>{f.body}</p>
        </div>
      </div>

      <div className="dp-stage" role="tabpanel" id="dp-panel" aria-labelledby={`dp-tab-${f.id}`}>
        {features.map((x, n) => (
          <div key={x.id} className={'dp-slot' + (n === i ? ' on' : '')} aria-hidden={n !== i}>
            {n === i ? x.render(t) : x.render(x.length)}
          </div>
        ))}
      </div>
    </div>
  )
}
