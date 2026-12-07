import { useEffect, useRef, useState } from 'react'
import { useApp } from '../../state/app'
import { ApiError } from '../../lib/types'
import { hasPlaceholder, splitPlaceholders } from '../../lib/placeholders'
import { track } from '../../lib/analytics'
import '../../styles/ai-field.css'

type Field = 'bullet' | 'summary'

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)
const mark = (s: string) => splitPlaceholders(s).map((p, i) => (i % 2 ? `<span class="ph">${esc(p)}</span>` : esc(p))).join('')
const reduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
const COLORS = ['#ffd27a', '#ffffff', '#ff9ec7', '#c4b5fd', '#fc8019']
const star = (x: number, y: number, r: number, c: string) =>
  `<path d="M${x} ${y - r}L${x + r * 0.28} ${y - r * 0.28}L${x + r} ${y}L${x + r * 0.28} ${y + r * 0.28}L${x} ${y + r}L${x - r * 0.28} ${y + r * 0.28}L${x - r} ${y}L${x - r * 0.28} ${y - r * 0.28}Z" fill="${c}"/>`

interface Part { x: number; y: number; vx: number; vy: number; r: number; t: number; life: number; c: string }

/**
 * The spell: a gradient ring and shimmer while the AI works, then a wand writes the new text over the old with a sparkle
 * trail, then a burst. Everything is drawn in an overlay above the textarea; the real value changes only at the end.
 */
async function spell(box: HTMLDivElement, before: string, result: Promise<string>): Promise<string> {
  const txt = box.querySelector<HTMLDivElement>('.ai-anim')!
  const wand = box.querySelector<SVGSVGElement>('.ai-wand')!
  const fx = box.querySelector<SVGSVGElement>('.ai-fx')!
  let parts: Part[] = []
  let raf = 0
  const puff = (x: number, y: number, n: number, speed: number, life: number) => {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, v = speed * (0.4 + Math.random() * 0.8)
      parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - speed * 0.2, r: 2 + Math.random() * 4, t: 0, life: life * (0.6 + Math.random() * 0.6), c: COLORS[i % COLORS.length] })
    }
  }
  const draw = (dt: number) => {
    parts = parts.filter((p) => (p.t += dt) < p.life)
    fx.innerHTML = parts.map((p) => {
      p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 60 * dt
      const k = 1 - p.t / p.life
      return `<g opacity="${k.toFixed(2)}">${star(p.x, p.y, p.r * (0.5 + k * 0.5), p.c)}</g>`
    }).join('')
  }
  const tipAt = (el: Element) => {
    const f = box.getBoundingClientRect(), r = el.getBoundingClientRect()
    return { x: r.right - f.left, y: r.top - f.top + r.height * 0.5 }
  }
  // The wand stays inside the field: its 46px box is clamped to the field's edges, whatever the text length (even empty).
  // Returns the star at its tip, where the sparkles come from.
  const place = (x: number, y: number, tilt: number) => {
    const w = box.clientWidth, h = box.clientHeight
    let tx = Math.min(Math.max(x - 6, 4), Math.max(4, w - 96))
    let ty = Math.min(Math.max(y - 40, 4), Math.max(4, h - 48))
    wand.style.transform = `translate(${tx}px,${ty}px) rotate(${tilt}deg)`
    // The tilt swings the wand past its unrotated box: nudge it back by what actually sticks out.
    const f = box.getBoundingClientRect(), r = wand.getBoundingClientRect()
    const dx = Math.max(0, f.left + 3 - r.left) - Math.max(0, r.right - (f.right - 46))
    const dy = Math.max(0, f.top + 3 - r.top) - Math.max(0, r.bottom - (f.bottom - 3))
    if (dx || dy) {
      tx += dx
      ty += dy
      wand.style.transform = `translate(${tx}px,${ty}px) rotate(${tilt}deg)`
    }
    return { x: tx + 38, y: ty + 11 }
  }
  const frames = (step: (now: number, dt: number) => boolean) => new Promise<void>((res) => {
    let last = performance.now()
    const f = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000)
      last = now
      if (step(now, dt)) raf = requestAnimationFrame(f)
      else res()
    }
    raf = requestAnimationFrame(f)
  })

  txt.innerHTML = mark(before)
  box.classList.add('casting')
  if (reduced()) {
    try {
      const out = await result
      box.classList.remove('casting')
      txt.style.opacity = '0'
      await sleep(200)
      return out
    } finally {
      box.classList.remove('casting')
      txt.style.opacity = ''
    }
  }

  let out: string | undefined
  let fail: unknown
  let settled = false
  result.then((v) => { out = v }, (e) => { fail = e }).finally(() => { settled = true })
  try {
    // Cast: the wand hovers at the end of the old text until the answer is back (at least a beat, so it never flickers).
    const end = document.createElement('span')
    txt.appendChild(end)
    wand.classList.add('show')
    const t0 = performance.now()
    await frames((now, dt) => {
      const p = tipAt(end), bob = Math.sin((now - t0) / 180) * 4
      const tip = place(p.x + 6, p.y - 4 + bob, -8 + Math.sin((now - t0) / 260) * 10)
      if (Math.random() < 0.35) puff(tip.x, tip.y, 1, 40, 0.7)
      draw(dt)
      return !(settled && now - t0 > 500)
    })
    if (fail !== undefined || out === undefined) throw fail ?? new Error('Rewrite failed')
    const target = out
    box.classList.remove('casting')
    box.classList.add('revealing')

    // Write: the new text appears behind the wand, the old text fades ahead of it.
    const n = target.length, dur = Math.min(2200, Math.max(1100, n * 16)), GL = '✦✧⋆·*'
    const t1 = performance.now()
    await frames((now, dt) => {
      const k = Math.min(1, (now - t1) / dur), e = k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2, i = Math.round(e * n)
      let scr = ''
      for (let j = 0; j < Math.min(4, n - i); j++) scr += GL[(Math.random() * GL.length) | 0]
      const rest = before.slice(Math.min(before.length, i + scr.length))
      txt.innerHTML = `<span class="nw">${mark(target.slice(0, i))}</span><span class="scr">${scr}</span><span class="old">${esc(rest)}</span>`
      const tip = txt.querySelector('.scr')!
      const p = tipAt(tip.textContent ? tip : txt.querySelector('.nw')!)
      const at = place(p.x + 2, p.y, -12 + Math.sin(now / 90) * 10)
      puff(at.x, at.y, 2, 70, 0.8)
      draw(dt)
      return k < 1
    })
    txt.innerHTML = mark(target)

    // Burst.
    const tail = document.createElement('span')
    txt.appendChild(tail)
    const p = tipAt(tail)
    const at = place(p.x + 2, p.y, -12)
    puff(at.x, at.y, 26, 180, 1.1)
    box.classList.remove('revealing')
    box.classList.add('flash')
    const t2 = performance.now()
    await frames((now, dt) => {
      draw(dt)
      if (now - t2 > 350) wand.classList.remove('show')
      return parts.length > 0
    })
    return target
  } finally {
    cancelAnimationFrame(raf)
    fx.innerHTML = ''
    wand.classList.remove('show')
    box.classList.remove('casting', 'revealing')
    setTimeout(() => box.classList.remove('flash'), 700)
  }
}

/**
 * A textarea with an AI rewrite icon in its bottom-right corner. The rewrite lands in place; undo and keep icons then take the
 * icon's place in the top-right corner until the person chooses (typing also keeps it). Placeholders such as [X%]
 * are highlighted (a mirror behind the transparent textarea) and listed in a hint until the person types the real number.
 */
export function AiField({ field, value, onChange, request, check, minLength, rows = 2, label, extra, meta, side }: {
  field: Field
  value: string
  onChange: (v: string) => void
  request: () => Promise<string>
  /** Runs before the animation; a message means there is nothing to rewrite yet. */
  check?: () => string | null
  minLength: number
  rows?: number
  label: string
  extra?: React.ReactNode
  meta?: React.ReactNode
  side?: React.ReactNode
}) {
  const { toast } = useApp()
  const box = useRef<HTMLDivElement>(null)
  const ref = useRef<HTMLTextAreaElement>(null)
  const [busy, setBusy] = useState(false)
  const [undo, setUndo] = useState<string | null>(null)
  useEffect(() => {
    const el = ref.current
    if (el) {
      el.style.height = 'auto'
      el.style.height = `${el.scrollHeight + 2}px`
    }
  }, [value, busy])

  const run = async () => {
    if (busy || !box.current) return
    if (value.trim().length < minLength && field === 'bullet') return toast('Write a rough bullet first, then rewrite it.', 'err')
    const why = check?.()
    if (why) return toast(why, 'err')
    const before = value
    const t0 = performance.now()
    setBusy(true)
    setUndo(null)
    try {
      const p = request()
      const out = await spell(box.current, before, p)
      track('writer_rewrite_requested', { field, ok: true, duration_ms: Math.round(performance.now() - t0) })
      if (out.trim() && out !== before) {
        onChange(out)
        setUndo(before)
      } else toast('That already reads well. Nothing to change.')
    } catch (e) {
      track('writer_rewrite_requested', { field, ok: false, duration_ms: Math.round(performance.now() - t0) })
      toast(e instanceof ApiError || e instanceof Error ? e.message : 'Rewrite failed. Try again.', 'err')
    } finally {
      setBusy(false)
    }
  }

  const ph = hasPlaceholder(value)
  return (
    <div className="ai-wrap">
      <div className="ai-row">
      <div ref={box} className={`ai-box${busy ? ' working' : ''}${undo !== null && !busy ? ' choosing' : ''}`}>
        <div className="ai-ring" aria-hidden="true" />
        <div className="ai-mirror textarea" aria-hidden="true">{splitPlaceholders(value).map((p, i) => (i % 2 ? <mark key={i}>{p}</mark> : p))}{'\u200b'}</div>
        <textarea
          ref={ref}
          className="textarea"
          rows={rows}
          value={value}
          readOnly={busy}
          aria-busy={busy}
          aria-label={label}
          onChange={(e) => { setUndo(null); onChange(e.target.value) }}
        />
        <div className="ai-anim textarea" aria-hidden="true" />
        <svg className="ai-wand" viewBox="0 0 46 46" aria-hidden="true">
          <path d="M6 40 L30 16" stroke="#3a3a40" strokeWidth="5" strokeLinecap="round" />
          <path d="M24 22 L30 16" stroke="#fff" strokeWidth="5" strokeLinecap="round" />
          <path d="M36 4 l2.2 5.3 5.3 2.2 -5.3 2.2 -2.2 5.3 -2.2-5.3 -5.3-2.2 5.3-2.2z" fill="#ffd27a" />
        </svg>
        <svg className="ai-fx" aria-hidden="true" />
        {undo !== null && !busy ? (
          // After a rewrite: undo and keep take the sparkle's place, top-right, until the person chooses.
          <div className="ai-pick" role="group" aria-label="AI rewrite applied">
            <button type="button" className="ai-ib" data-tip="Undo" aria-label="Undo AI rewrite" onClick={() => { track('writer_rewrite_undone', { field }); onChange(undo); setUndo(null); ref.current?.focus() }}>
              <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 14L4 9l5-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /><path d="M4 9h10.5a5.5 5.5 0 010 11H11" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
            </button>
            <button type="button" className="ai-ib keep" data-tip="Keep" aria-label="Keep AI rewrite" onClick={() => { track('writer_rewrite_kept', { field }); setUndo(null); ref.current?.focus() }}>
              <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" /></svg>
            </button>
          </div>
        ) : (
          <button type="button" className={`ai-ib ai-go${busy ? ' busy' : ''}`} onClick={run} disabled={busy} data-tip={busy ? 'Rewriting…' : 'AI rewrite'} aria-label={busy ? 'Rewriting with AI' : 'AI rewrite'}>
            <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path className="st" d="M10 2.5l1.9 5.1 5.1 1.9-5.1 1.9L10 16.5l-1.9-5.1L3 9.5l5.1-1.9z" fill="currentColor" /><path className="st" d="M18.5 13l.95 2.55L22 16.5l-2.55.95L18.5 20l-.95-2.55L15 16.5l2.55-.95z" fill="#ffb347" /></svg>
          </button>
        )}
      </div>
      {side}
      </div>
      {(meta || extra) && (
        <div className="meta">
          {meta}
          <span style={{ flex: 1 }} />
          {extra}
        </div>
      )}
      {ph && !busy && <p className="ai-hint">Replace the highlighted <mark>[blanks]</mark> with your real numbers before you compile.</p>}
    </div>
  )
}
