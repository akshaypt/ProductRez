import { useEffect, useRef } from 'react'
import '../../styles/preview-fx.css'

// First load of the preview: the page is fabricated. Particles spin in a reactor core over an empty, glass-like page
// for as long as the first compile takes; once the PDF has been drawn underneath, they fly to its real ink and cool
// from orange to black, the paper turns solid, and the chamber fades away to show the PDF in exactly the same place.

const N = 2200
const HOT = ['rgba(252,128,25,.7)', 'rgba(255,170,95,.9)', 'rgba(255,238,220,1)']
const COOL = ['#1c1c1c', '#6a4123', '#d46c12']

type P = { x: number; y: number; heat: number; r0: number; a: number; w: number; ph: number; k: number; yo: number; dep: boolean; sx: number; sy: number; tx: number; ty: number; dl: number; cv: number }

const reduceMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches

/** Dark ink on the page canvas, in this overlay's coordinates. */
function inkPoints(page: HTMLCanvasElement, overlay: HTMLElement, n: number) {
  const ctx = page.getContext('2d', { willReadFrequently: true })
  if (!ctx || !page.width || !page.clientWidth) return null
  const { data, width, height } = ctx.getImageData(0, 0, page.width, page.height)
  const s = page.width / page.clientWidth
  const pr = page.getBoundingClientRect(), or = overlay.getBoundingClientRect()
  const step = Math.max(1, Math.round(s))
  const all: number[] = []
  for (let y = 0; y < height; y += step) for (let x = 0; x < width; x += step) {
    const i = (y * width + x) * 4
    if (data[i + 3] > 128 && data[i] + data[i + 1] + data[i + 2] < 420) all.push(x / s, y / s)
  }
  if (!all.length) return null
  const out: Array<{ x: number; y: number }> = []
  const m = all.length / 2
  for (let i = 0; i < n; i++) { const k = (Math.random() * m | 0) * 2; out.push({ x: pr.left - or.left + all[k], y: pr.top - or.top + all[k + 1] }) }
  return out
}

export function Fabricator({ ready, aspect, onDone }: { ready: boolean; aspect: number; onDone: () => void }) {
  const root = useRef<HTMLDivElement>(null)
  const sizer = useRef<HTMLDivElement>(null)
  const baseRef = useRef<HTMLCanvasElement>(null)
  const fxRef = useRef<HTMLCanvasElement>(null)
  const readyRef = useRef(ready)
  const doneRef = useRef(onDone)
  readyRef.current = ready
  doneRef.current = onDone

  useEffect(() => {
    const el = root.current, bc = baseRef.current, fc = fxRef.current, sz = sizer.current
    if (!el || !bc || !fc || !sz) return
    const b = bc.getContext('2d')!, f = fc.getContext('2d')!
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    const reduce = reduceMotion()
    let W = 0, H = 0, raf = 0, stop = false
    let R = { x: 0, y: 0, w: 0, h: 0 }
    let mode: 'busy' | 'assemble' | 'fade' = 'busy'
    let ps: P[] = []
    const t0 = performance.now()
    let last = t0, ta = 0, readyAt = 0

    const size = () => {
      W = el.clientWidth; H = el.clientHeight
      for (const c of [bc, fc]) { c.width = Math.round(W * dpr); c.height = Math.round(H * dpr) }
      b.setTransform(dpr, 0, 0, dpr, 0, 0); f.setTransform(dpr, 0, 0, dpr, 0, 0)
      R = { x: sz.offsetLeft, y: sz.offsetTop, w: sz.offsetWidth, h: sz.offsetHeight }
    }
    const ro = new ResizeObserver(size)
    ro.observe(el)
    size()

    const mk = (x: number, y: number): P => {
      const r0 = 8 + Math.pow(Math.random(), 0.75) * R.w * 0.5
      return { x, y, heat: 1, r0, a: Math.random() * 6.283, w: 1 + 80 / (r0 + 18), ph: Math.random() * 6.283, k: 1.3 + Math.random() * 2.4, yo: (Math.random() - 0.5) * r0 * 0.2, dep: false, sx: 0, sy: 0, tx: 0, ty: 0, dl: 0, cv: 0 }
    }
    if (!reduce) for (let i = 0; i < N; i++) {
      const a = Math.random() * 6.283, d = Math.max(W, H) * (0.5 + Math.random() * 0.5)
      ps.push(mk(W / 2 + Math.cos(a) * d, R.y + R.h / 2 + Math.sin(a) * d))
    }

    const glassFrame = (alpha: number) => {
      b.clearRect(0, 0, W, H)
      if (alpha > 0) {
        b.save(); b.globalAlpha = alpha
        b.strokeStyle = 'rgba(255,255,255,.06)'; b.lineWidth = 1; b.beginPath()
        for (let x = R.x + 12.5; x < R.x + R.w; x += 12) { b.moveTo(x, R.y); b.lineTo(x, R.y + R.h) }
        for (let y = R.y + 12.5; y < R.y + R.h; y += 12) { b.moveTo(R.x, y); b.lineTo(R.x + R.w, y) }
        b.stroke()
        b.setLineDash([3, 5]); b.strokeStyle = 'rgba(252,128,25,.45)'; b.strokeRect(R.x + 0.5, R.y + 0.5, R.w - 1, R.h - 1); b.setLineDash([])
        b.strokeStyle = '#fc8019'; b.lineWidth = 2
        const L = 14
        for (const [x, y, sx, sy] of [[R.x, R.y, 1, 1], [R.x + R.w, R.y, -1, 1], [R.x, R.y + R.h, 1, -1], [R.x + R.w, R.y + R.h, -1, -1]]) {
          b.beginPath(); b.moveTo(x, y + sy * L); b.lineTo(x, y); b.lineTo(x + sx * L, y); b.stroke()
        }
        b.restore()
      }
      if (alpha < 1) { b.save(); b.globalAlpha = 1 - alpha; b.fillStyle = '#fff'; b.fillRect(R.x, R.y, R.w, R.h); b.restore() }
    }

    const finish = () => {
      if (mode === 'fade') return
      mode = 'fade'
      el.classList.add('is-out')
      window.setTimeout(() => { if (!stop) doneRef.current() }, 450)
    }

    const assemble = (pts: Array<{ x: number; y: number }>) => {
      ps.forEach((p, i) => {
        const q = pts[i]
        p.tx = q.x; p.ty = q.y; p.dl = Math.max(0, Math.min(1, (q.y - R.y) / R.h)) * 0.6 + Math.random() * 0.18
        p.cv = (Math.random() - 0.5) * 70; p.dep = false
      })
      mode = 'assemble'; ta = performance.now()
    }

    const frame = (now: number) => {
      if (stop) return
      const dt = Math.min(0.05, (now - last) / 1000); last = now
      const e = (now - t0) / 1000, cx = R.x + R.w / 2, cy = R.y + Math.min(R.h, H) / 2

      // swirl for at least 1.4 s, even when the PDF is already there (the phone opens the preview after it is built)
      if (mode === 'busy' && readyRef.current && now - t0 > 1400) {
        if (!readyAt) readyAt = now
        const page = el.parentElement?.querySelector<HTMLCanvasElement>('canvas.pdf-page')
        const pts = page && !reduce ? inkPoints(page, el, N) : null
        if (pts) assemble(pts)
        else if (reduce || now - readyAt > 4000) finish() // nothing to aim at: just reveal the PDF
      }
      const ea = (now - ta) / 1000
      if (mode === 'busy') glassFrame(1)
      else if (mode === 'assemble') {
        glassFrame(1 - Math.min(1, Math.max(0, (ea - 0.7) / 0.75)))
        if (ea > 1.85) finish()
      }
      if (reduce) { raf = requestAnimationFrame(frame); return }

      f.globalCompositeOperation = 'destination-out'; f.fillStyle = 'rgba(0,0,0,.32)'; f.fillRect(0, 0, W, H)
      const hot: number[][] = [[], [], []], cool: number[][] = [[], [], []]
      for (const p of ps) {
        const t = mode !== 'busy' ? (ea - p.dl) / 0.95 : -1
        let depth = 1
        if (t >= 0) {
          if (!p.dep) { p.dep = true; p.sx = p.x; p.sy = p.y }
          const tt = Math.min(1, t), k = 1 - Math.pow(1 - tt, 3), dx = p.tx - p.sx, dy = p.ty - p.sy, L = Math.hypot(dx, dy) || 1, o = Math.sin(Math.PI * tt) * p.cv
          p.x = p.sx + dx * k - dy / L * o; p.y = p.sy + dy * k + dx / L * o
          p.heat = tt < 0.55 ? 1 : 1 - (tt - 0.55) / 0.45
        } else {
          p.a += p.w * dt
          const r = p.r0 * (1 + 0.1 * Math.sin(e * 1.7 + p.ph)), tx = cx + Math.cos(p.a) * r, ty = cy + Math.sin(p.a) * r * 0.36 + p.yo, q = 1 - Math.exp(-p.k * dt)
          p.x += (tx - p.x) * q; p.y += (ty - p.y) * q
          depth = (Math.sin(p.a) + 1) / 2
        }
        if (p.heat > 0.5) hot[Math.min(2, depth * 3 | 0)].push(p.x, p.y, 1.1 + depth * 1.4)
        else cool[p.heat > 0.28 ? 2 : p.heat > 0.06 ? 1 : 0].push(p.x, p.y, 1.15)
      }
      const coreA = mode === 'busy' ? Math.min(1, e / 0.5) : Math.max(0, 1 - ea / 0.7)
      f.globalCompositeOperation = 'lighter'
      if (coreA > 0) {
        const RR = R.w * 0.5, pu = 1 + 0.1 * Math.sin(e * 4), g = f.createRadialGradient(cx, cy, 0, cx, cy, 30 * pu)
        g.addColorStop(0, `rgba(255,232,205,${0.5 * coreA})`); g.addColorStop(0.45, `rgba(252,128,25,${0.22 * coreA})`); g.addColorStop(1, 'rgba(252,128,25,0)')
        f.fillStyle = g; f.fillRect(cx - 45, cy - 45, 90, 90)
        f.lineWidth = 1; f.setLineDash([2, 8]); f.strokeStyle = `rgba(252,128,25,${0.16 * coreA})`
        f.lineDashOffset = -e * 40; f.beginPath(); f.ellipse(cx, cy, RR, RR * 0.36, 0, 0, 6.283); f.stroke()
        f.lineDashOffset = e * 26; f.beginPath(); f.ellipse(cx, cy, RR * 0.6, RR * 0.6 * 0.36, 0, 0, 6.283); f.stroke(); f.setLineDash([])
      }
      hot.forEach((a, i) => { f.fillStyle = HOT[i]; for (let j = 0; j < a.length; j += 3) f.fillRect(a[j], a[j + 1], a[j + 2], a[j + 2]) })
      f.globalCompositeOperation = 'source-over'
      cool.forEach((a, i) => { f.fillStyle = COOL[i]; for (let j = 0; j < a.length; j += 3) f.fillRect(a[j], a[j + 1], a[j + 2], a[j + 2]) })
      raf = requestAnimationFrame(frame)
    }
    raf = requestAnimationFrame(frame)
    return () => { stop = true; cancelAnimationFrame(raf); ro.disconnect() }
  }, [])

  return (
    <>
      <div ref={sizer} className="fab-sizer" style={{ aspectRatio: String(aspect) }} aria-hidden="true" />
      <div ref={root} className="fab" aria-hidden="true">
        <canvas ref={baseRef} />
        <canvas ref={fxRef} />
      </div>
    </>
  )
}
