import { useEffect, useRef, useState, type ReactNode } from 'react'
import '../../styles/preview-fx.css'

// Compile: the PDF tilts onto a scanning table. A laser sweeps the page, every line of the current PDF gets a measured
// box, and a checklist with a mission clock runs through the typesetting steps. When the new PDF lands the page springs
// flat and a ring pulses out. The boxes and widths come from the PDF itself; the glyph count from the resume text.

type Box = { x: number; y: number; w: number; h: number; d: number; label?: string }
type Phase = 'off' | 'busy' | 'done'

// Steps advance on a fixed rhythm; the last one stays open until the compile really ends.
const STEPS = [0.35, 0.9, 0.6, 0.6]
const ENDS = STEPS.map((_, i) => STEPS.slice(0, i + 1).reduce((a, b) => a + b, 0))

/** Lines of ink on each page canvas, as boxes in the rig's coordinates. Gaps wider than 3% of the page split a line. */
function lineBoxes(rig: HTMLElement, pageWidthPt: number): { boxes: Box[]; scan: Box | null } {
  const boxes: Box[] = []
  let scan: Box | null = null
  const total = rig.offsetHeight || 1
  for (const c of Array.from(rig.querySelectorAll<HTMLCanvasElement>('canvas.pdf-page'))) {
    const ctx = c.getContext('2d', { willReadFrequently: true })
    if (!ctx || !c.width || !c.clientWidth) continue
    let ox = 0, oy = 0
    for (let el: HTMLElement | null = c; el && el !== rig; el = el.offsetParent as HTMLElement | null) { ox += el.offsetLeft; oy += el.offsetTop }
    if (!scan) scan = { x: ox, y: oy, w: c.clientWidth, h: c.clientHeight, d: 0 }
    const { data, width, height } = ctx.getImageData(0, 0, c.width, c.height)
    const s = c.width / c.clientWidth
    const ink = (x: number, y: number) => { const i = (y * width + x) * 4; return data[i + 3] > 128 && data[i] + data[i + 1] + data[i + 2] < 540 }
    const rowInk = (y: number) => { for (let x = 0; x < width; x += 2) if (ink(x, y)) return true; return false }
    const minH = height * 0.006, gap = width * 0.03
    let y = 0
    while (y < height && boxes.length < 90) {
      if (!rowInk(y)) { y++; continue }
      const y0 = y
      while (y < height && rowInk(y)) y++
      const y1 = y
      if (y1 - y0 < minH) continue // section rules and hairlines
      let x = 0, segStart = -1, lastInk = -1
      const flush = () => {
        if (segStart < 0) return
        const w = (lastInk - segStart + 1) / s
        boxes.push({ x: ox + segStart / s, y: oy + y0 / s, w, h: (y1 - y0) / s, d: (oy + y0 / s) / total, label: boxes.length % 3 === 1 ? `${Math.round(w / c.clientWidth * pageWidthPt)} pt` : undefined })
        segStart = -1
      }
      for (; x < width; x += 2) {
        let hit = false
        for (let yy = y0; yy < y1; yy += 2) if (ink(x, yy)) { hit = true; break }
        if (hit) { if (segStart < 0) segStart = x; lastInk = x } else if (segStart >= 0 && x - lastInk > gap) flush()
      }
      flush()
    }
  }
  return { boxes, scan }
}

export function MissionControl({ active, glyphs, pageWidthPt, children }: { active: boolean; glyphs: number; pageWidthPt: number; children: ReactNode }) {
  const rig = useRef<HTMLDivElement>(null)
  const [phase, setPhase] = useState<Phase>('off')
  const [boxes, setBoxes] = useState<Box[]>([])
  const [scan, setScan] = useState<Box | null>(null)
  const [t, setT] = useState(0)
  const t0 = useRef(0)
  const end = useRef(0)
  const now = useRef<Phase>('off')
  const go = (p: Phase) => { now.current = p; setPhase(p) }

  useEffect(() => {
    if (active) {
      window.clearTimeout(end.current)
      // The PDF may still be drawing (the phone opens this screen and compiles in the same tap): look again until it is there.
      let tries = 0, retry = 0
      const measure = () => {
        if (!rig.current || now.current !== 'busy') return
        let found = false
        try { const r = lineBoxes(rig.current, pageWidthPt); setBoxes(r.boxes); setScan(r.scan); found = !!r.scan } catch { setBoxes([]); setScan(null) }
        if (!found && ++tries < 12) retry = window.setTimeout(measure, 150)
      }
      t0.current = performance.now(); setT(0); go('busy')
      measure()
      return () => window.clearTimeout(retry)
    } else if (now.current === 'busy') {
      go('done')
      end.current = window.setTimeout(() => go('off'), 1300)
    }
  }, [active, pageWidthPt])
  useEffect(() => () => window.clearTimeout(end.current), [])

  useEffect(() => {
    if (phase !== 'busy') return
    const id = window.setInterval(() => setT((performance.now() - t0.current) / 1000), 60)
    return () => window.clearInterval(id)
  }, [phase])

  const idx = phase === 'done' ? STEPS.length + 1 : ENDS.filter((e) => t >= e).length
  const shown = idx < 1 ? 0 : idx === 1 ? Math.round(glyphs * Math.min(1, (t - ENDS[0]) / STEPS[1])) : glyphs
  const steps = ['Reading sections', `Setting ${shown.toLocaleString()} glyphs`, 'Kerning pairs', 'Breaking lines', 'Rendering PDF']
  const on = phase !== 'off'

  return (
    <>
      {on && <div className={`mc-bg ${phase === 'done' ? 'is-out' : ''}`} aria-hidden="true" />}
      <div ref={rig} className={`mc-rig ${on ? `mc-${phase}` : ''}`}>
        {on && <div className="mc-floor" aria-hidden="true" />}
        {children}
        {on && (
          <div className="mc-over" aria-hidden="true">
            {boxes.map((b, i) => (
              <i key={i} className="mc-box" data-l={b.label} style={{ left: b.x, top: b.y, width: b.w, height: b.h, animationDelay: `${(b.d * 1.2).toFixed(2)}s` }} />
            ))}
            {scan && <span className="mc-scan" style={{ left: scan.x, top: scan.y, width: scan.w, height: scan.h }}><i className="mc-laser" /></span>}
          </div>
        )}
      </div>
      {on && (
        <div className={`mc-hud ${phase === 'done' ? 'is-out' : ''}`} aria-hidden="true">
          <ol>{steps.map((s, i) => <li key={i} className={i < idx ? 'ok' : i === idx ? 'on' : ''}>{s}</li>)}</ol>
          <span className="mc-clk">T+ {t.toFixed(2)}s</span>
        </div>
      )}
      {phase === 'done' && <i className="mc-shock" aria-hidden="true" />}
    </>
  )
}
