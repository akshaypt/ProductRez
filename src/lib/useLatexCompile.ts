import { useCallback, useEffect, useRef, useState } from 'react'
import type { Api, CompileResult } from './types'

export type CompileStatus = 'idle' | 'compiling' | 'ok' | 'error' | 'unavailable'

/**
 * Compiles LaTeX to a real PDF a moment after the person stops typing, like Overleaf's auto-compile.
 * The last good PDF stays on screen while a newer version compiles or has errors.
 */
export function useLatexCompile(api: Api | null, source: string, enabled: boolean, delay = 1200) {
  const [status, setStatus] = useState<CompileStatus>('idle')
  const [last, setLast] = useState<CompileResult | null>(null) // latest answer, good or bad
  const [good, setGood] = useState<CompileResult | null>(null) // latest answer that produced a PDF
  const seq = useRef(0)
  const dead = useRef(false) // no compiler here: stop asking
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const latest = useRef(source)
  latest.current = source

  const run = useCallback(async () => {
    if (!api || dead.current) return
    const mine = ++seq.current
    setStatus('compiling')
    try {
      const r = await api.compileLatex(latest.current)
      if (mine !== seq.current) return // a newer compile started
      if (r.unavailable) { dead.current = true; setStatus('unavailable'); setLast(r); return }
      setLast(r)
      if (r.ok && r.pdf) { setGood(r); setStatus('ok') } else setStatus('error')
    } catch {
      if (mine !== seq.current) return
      setLast({ ok: false, errors: [{ line: null, message: 'Could not compile. Check your connection and try again.' }], warnings: [] })
      setStatus('error')
    }
  }, [api])

  useEffect(() => {
    if (!enabled || !api || dead.current) return
    clearTimeout(timer.current)
    // The first compile is immediate; edits wait for a pause in typing.
    timer.current = setTimeout(run, seq.current === 0 ? 0 : delay)
    return () => clearTimeout(timer.current)
  }, [source, enabled, api, delay, run])

  return { status, last, good, recompile: run, unavailable: status === 'unavailable' }
}
