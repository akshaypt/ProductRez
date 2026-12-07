import { useCallback, useEffect, useRef, useState } from 'react'
import type { Api, CompileResult } from './types'

export type CompileStatus = 'idle' | 'compiling' | 'ok' | 'error' | 'unavailable'

/**
 * Compiles LaTeX to a real PDF on request, like Overleaf's manual mode. Each compile takes a few seconds, so compiling on every
 * keystroke only made the preview lag behind the typing. Instead the document compiles once when it opens, and again when the
 * person asks (Update preview, Ctrl/Cmd+Enter) or makes a design change. `stale` says the preview no longer matches the draft.
 * The last good PDF stays on screen while a newer version compiles or has errors.
 */
export function useLatexCompile(api: Api | null, source: string, enabled: boolean, resetKey: string | null = null) {
  const [status, setStatus] = useState<CompileStatus>('idle')
  const [last, setLast] = useState<CompileResult | null>(null) // latest answer, good or bad
  const [good, setGood] = useState<CompileResult | null>(null) // latest answer that produced a PDF
  const [goodSource, setGoodSource] = useState<string | null>(null) // the source that `good` was made from
  const [triedSource, setTriedSource] = useState<string | null>(null) // the source of the latest attempt, good or bad
  const seq = useRef(0)
  const hadGood = useRef(false) // this document has produced a PDF, so a compiler exists
  const latest = useRef(source)
  latest.current = source

  const compile = useCallback(async () => {
    if (!api) return
    const mine = ++seq.current
    const src = latest.current
    setStatus('compiling')
    try {
      const r = await api.compileLatex(src)
      if (mine !== seq.current) return // a newer compile started
      setTriedSource(src)
      // Unreachable before any PDF: there is no compiler here, show the built-in preview. After one worked, it is a hiccup: retryable.
      if (r.unavailable) { setLast(r); setStatus(hadGood.current ? 'error' : 'unavailable'); return }
      setLast(r)
      if (r.ok && r.pdf) { hadGood.current = true; setGood(r); setGoodSource(src); setStatus('ok') } else setStatus('error')
    } catch {
      if (mine !== seq.current) return
      setTriedSource(src)
      setLast({ ok: false, errors: [{ line: null, message: 'Could not compile. Check your connection and try again.' }], warnings: [] })
      setStatus('error')
    }
  }, [api])

  /** Use a PDF made elsewhere (the download builds one from the latest draft) as the preview. */
  const adopt = useCallback((src: string, r: CompileResult) => {
    if (!r.ok || !r.pdf) return
    seq.current++
    hadGood.current = true
    setGood(r); setGoodSource(src); setTriedSource(src); setLast(r); setStatus('ok')
  }, [])

  // A different document must never show the previous one's PDF: reset, then compile it once so the preview opens filled.
  useEffect(() => {
    seq.current++
    hadGood.current = false
    setGood(null); setGoodSource(null); setTriedSource(null); setLast(null); setStatus('idle')
  }, [resetKey])
  const opened = useRef<string | null>(null)
  useEffect(() => {
    if (!enabled || !api || !source) return
    const key = resetKey ?? ''
    if (opened.current === key) return
    opened.current = key
    void compile()
  }, [enabled, api, source, resetKey, compile])

  const compiling = status === 'compiling'
  // Behind the draft: the shown PDF (or the last failed attempt) was made from older text.
  const stale = !!source && status !== 'unavailable' && (triedSource ?? goodSource) !== null && (triedSource ?? goodSource) !== source

  return { status, last, good, compile, adopt, compiling, stale, unavailable: status === 'unavailable' }
}
