import { useEffect, useRef, useState } from 'react'

/** Shows a compiled PDF as sharp canvases, one per page, sized to the container. Re-renders when the bytes change and keeps the scroll position. */
export function PdfView({ bytes, label = 'Compiled resume' }: { bytes: Uint8Array; label?: string }) {
  const box = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    const el = box.current
    if (!el) return
    // The PDF's height follows its width, so a scrollbar that appears because of it can narrow it again: a loop that makes
    // the panel shake. A width that flips back to the one before within a moment is that loop, so it settles on the narrower.
    const seen: { w: number; t: number }[] = []
    let locked: number | null = null
    const measure = () => {
      const w = Math.floor(el.clientWidth)
      const now = performance.now()
      // Settled after a flip: ignore the scrollbar-sized wobble, follow only a real resize.
      if (locked !== null && Math.abs(w - locked) <= 24) return
      locked = null
      const prev = seen[seen.length - 2]
      if (prev && prev.w === w && now - prev.t < 600) {
        locked = Math.min(w, seen[seen.length - 1].w)
        setWidth(locked)
        return
      }
      seen.push({ w, t: now })
      if (seen.length > 3) seen.shift()
      setWidth(w)
    }
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    measure()
    return () => ro.disconnect()
  }, [])

  useEffect(() => {
    const el = box.current
    if (!el || width < 50) return
    let cancelled = false
    const tasks: Array<{ cancel: () => void }> = []
    ;(async () => {
      try {
        const pdfjs = await import('pdfjs-dist')
        const workerUrl = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default
        pdfjs.GlobalWorkerOptions.workerSrc = workerUrl
        const doc = await pdfjs.getDocument({ data: bytes.slice() }).promise // slice: pdf.js takes ownership of the buffer
        if (cancelled) return
        const dpr = Math.min(window.devicePixelRatio || 1, 2)
        const canvases: HTMLCanvasElement[] = []
        for (let n = 1; n <= doc.numPages; n++) {
          const page = await doc.getPage(n)
          if (cancelled) return
          const base = page.getViewport({ scale: 1 })
          const scale = width / base.width
          const vp = page.getViewport({ scale: scale * dpr })
          const c = document.createElement('canvas')
          c.width = Math.floor(vp.width)
          c.height = Math.floor(vp.height)
          c.style.width = `${width}px`
          c.style.height = `${Math.floor(vp.height / dpr)}px`
          c.className = 'pdf-page'
          c.setAttribute('aria-label', `${label}, page ${n} of ${doc.numPages}`)
          const task = page.render({ canvasContext: c.getContext('2d')!, viewport: vp, canvas: c } as never)
          tasks.push(task)
          await task.promise
          canvases.push(c)
        }
        if (cancelled) return
        // Swap all pages in at once so the preview never flashes empty.
        el.replaceChildren(...canvases)
        setFailed(false)
      } catch (e) {
        if (!cancelled && (e as { name?: string })?.name !== 'RenderingCancelledException') setFailed(true)
      }
    })()
    return () => { cancelled = true; tasks.forEach((t) => { try { t.cancel() } catch { /* already done */ } }) }
  }, [bytes, width, label])

  return (
    <div className="pdf-view" role="img" aria-label={label}>
      <div ref={box} className="pdf-pages" />
      {failed && <p className="muted" style={{ padding: 16 }}>The PDF could not be shown. Use Download PDF instead.</p>}
    </div>
  )
}
