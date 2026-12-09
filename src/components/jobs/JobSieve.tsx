import { useEffect, useRef } from 'react'
import '../../styles/job-sieve.css'

// Loading the jobs list: roles stream left to right through a gate for each of the person's filters. Roles that don't fit
// turn grey and drop out at a gate; roles that fit glow orange and pile up under Matches. When real jobs are known, the
// cards are real roles and "fits" means the role is in the person's filtered list.

export type SieveItem = { t: string; c?: string; yes: boolean }

const FALLBACK = ['Product Manager', 'Senior Product Manager', 'Lead Product Manager', 'Group Product Manager', 'Associate Product Manager',
  'Principal Product Manager', 'Product Manager, Growth', 'Senior PM, Platform', 'Product Manager, Payments', 'Director of Product']
const GX = [0.3, 0.5, 0.7]

export function JobSieve({ gates, pool }: { gates: string[]; pool: SieveItem[] }) {
  const box = useRef<HTMLDivElement>(null)
  const bin = useRef<HTMLDivElement>(null)
  const poolRef = useRef(pool)
  poolRef.current = pool

  useEffect(() => {
    const el = box.current, b = bin.current
    if (!el || !b || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    let alive = true, n = 0
    const gateEls = Array.from(el.querySelectorAll<HTMLElement>('.js-gate'))
    const flash = (i: number) => { const g = gateEls[i]; if (!g) return; g.classList.add('flash'); window.setTimeout(() => g.classList.remove('flash'), 160) }
    const next = (): SieveItem => {
      const p = poolRef.current
      if (p.length) {
        // keep roughly a third of the cards as matches so the sieve visibly sorts, whatever the real ratio is
        const want = Math.random() < 0.32, side = p.filter((x) => x.yes === want)
        const from = side.length ? side : p
        return from[Math.random() * from.length | 0]
      }
      return { t: FALLBACK[Math.random() * FALLBACK.length | 0], yes: Math.random() < 0.32 }
    }
    const one = () => {
      if (!alive) return
      const W = el.clientWidth, H = el.clientHeight, small = W < 640, cw = small ? 130 : 180, v = small ? 170 : 300
      const endX = W - (small ? 76 : 146) - cw, lanes = Math.max(4, Math.floor((H - 90) / 44)), lane = n++ % lanes
      const it = next(), fail = it.yes ? -1 : Math.random() * 3 | 0
      const card = document.createElement('div')
      card.className = 'js-job'
      const tb = document.createElement('b'); tb.textContent = it.t; card.appendChild(tb)
      if (it.c) { const s = document.createElement('small'); s.textContent = it.c; card.appendChild(s) }
      card.style.top = `${(small ? 74 : 58) + lane * ((H - (small ? 104 : 90)) / lanes)}px`
      card.style.width = `${cw}px`
      el.appendChild(card)
      const stopX = fail < 0 ? endX : GX[fail] * W - cw - 4
      GX.forEach((g, i) => { if (fail < 0 || i < fail) window.setTimeout(() => alive && flash(i), (g * W) / v * 1000) })
      card.animate([{ transform: `translateX(${-cw}px)` }, { transform: `translateX(${stopX}px)` }], { duration: Math.max(0, (stopX + cw) / v * 1000), easing: 'linear', fill: 'forwards' })
        .finished.then(() => {
          if (!alive) return
          if (fail >= 0) {
            flash(fail); card.classList.add('no')
            card.animate([{ transform: `translateX(${stopX}px)` }, { transform: `translateX(${stopX - 10}px) translateY(46px) rotate(-6deg)`, opacity: 0 }], { duration: 600, easing: 'cubic-bezier(.5,0,.8,.5)', fill: 'forwards' })
              .finished.then(() => card.remove(), () => card.remove())
          } else {
            card.classList.add('yes')
            card.animate([{ opacity: 1 }, { opacity: 0, transform: `translateX(${endX + 40}px) scale(.6)` }], { duration: 350, fill: 'forwards' })
              .finished.then(() => { card.remove(); if (alive && b.children.length < 26) b.appendChild(document.createElement('i')) }, () => card.remove())
          }
        }, () => card.remove())
    }
    one()
    const id = window.setInterval(one, 240)
    return () => { alive = false; window.clearInterval(id); el.querySelectorAll('.js-job').forEach((c) => c.remove()) }
  }, [])

  return (
    <div className="js-box" ref={box} role="status" aria-busy="true">
      <span className="pl-sr">Finding roles that fit your profile</span>
      {gates.map((g, i) => <div key={i} className="js-gate" style={{ left: `${GX[i] * 100}%` }} aria-hidden="true"><span>{g}</span></div>)}
      <div className="js-bin" ref={bin} aria-hidden="true" />
    </div>
  )
}
