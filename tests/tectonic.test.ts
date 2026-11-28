import { execSync } from 'node:child_process'
import { existsSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
// @ts-expect-error plain ESM module with no types
import { adapt, compileTectonic, parse } from '../services/latex-compiler/tectonic.mjs'
// @ts-expect-error plain ESM module with no types
import handler from '../api/compile.mjs'
import { buildLatex, TEMPLATES } from '@latex'
import { sampleResume } from '../src/lib/resume'

// Needs the runtime that `node scripts/fetch-tectonic.mjs` builds (Linux x64). Skipped where it is not there.
const RUNTIME = new URL('../tectonic-runtime/', import.meta.url).pathname
const have = existsSync(join(RUNTIME, 'bin', 'tectonic')) && existsSync(join(RUNTIME, 'cache', 'Tectonic'))
const real = have ? describe : describe.skip

const pdfText = (b64: string) => {
  const f = join(mkdtempSync(join(tmpdir(), 'pdf-')), 'o.pdf')
  writeFileSync(f, Buffer.from(b64, 'base64'))
  return execSync(`pdftotext -layout ${f} -`).toString()
}
const haveTxt = (() => { try { execSync('pdftotext -v', { stdio: 'ignore' }); return true } catch { return false } })()

describe('adapt / parse (no engine needed)', () => {
  it('replaces the pdfTeX-only Unicode lines and keeps line numbers', () => {
    const src = 'a\n\\input{glyphtounicode}\n\\pdfgentounicode=1\nb'
    const out = adapt(src)
    expect(out.split('\n')).toHaveLength(4)
    expect(out).not.toMatch(/glyphtounicode|pdfgentounicode/)
  })
  it('reads Tectonic errors with the line', () => {
    const r = parse('note: Running TeX ...\nerror: main.tex:30: Undefined control sequence\nerror: halted on potentially-recoverable error as specified\n')
    expect(r.errors).toEqual([{ line: 30, message: 'Undefined control sequence', context: '' }])
  })
})

real('Tectonic compile (offline, from the shipped cache)', () => {
  it('compiles every ProductRez template', async () => {
    for (const t of TEMPLATES) {
      const tex = buildLatex(sampleResume(), t.id, { paper: 'letter', fontSize: t.fontSize, accent: t.accentDefault, boldMetrics: false })
      const r = await compileTectonic(tex, RUNTIME)
      expect(r.errors, t.id).toEqual([])
      expect(r.ok, t.id).toBe(true)
      expect(Buffer.from(r.pdf, 'base64').subarray(0, 4).toString()).toBe('%PDF')
      expect(r.pages, t.id).toBe(1)
    }
  }, 120000)

  it('compiles every template with the Indian sample, on one page', async () => {
    for (const t of TEMPLATES) {
      const r = await compileTectonic(buildLatex(sampleResume('in'), t.id, { paper: 'a4', fontSize: t.fontSize, accent: t.accentDefault, boldMetrics: false }), RUNTIME)
      expect(r.errors, t.id).toEqual([])
      expect(r.ok, t.id).toBe(true)
      expect(r.pages, t.id).toBe(1)
    }
  }, 120000)

  it.skipIf(!haveTxt)('keeps a clean text layer in reading order (what an ATS extracts)', async () => {
    const r = await compileTectonic(buildLatex(sampleResume(), 'ledger', { paper: 'letter', fontSize: 11, accent: '', boldMetrics: false }), RUNTIME)
    const text = pdfText(r.pdf)
    expect(text).toMatch(/Alex Morgan/)
    expect(text).toMatch(/Northwind Pay/)
    const low = text.toLowerCase() // small-caps headings come out as SUMMARY, which is what an ATS expects
    expect(low.indexOf('summary')).toBeGreaterThan(-1)
    expect(low.indexOf('summary')).toBeLessThan(low.indexOf('experience'))
    expect(low.indexOf('experience')).toBeLessThan(low.indexOf('education'))
  }, 30000)

  it('is fast once warm', async () => {
    const tex = buildLatex(sampleResume(), 'roadmap', { paper: 'letter', fontSize: 11, accent: '', boldMetrics: false })
    await compileTectonic(tex, RUNTIME)
    const r = await compileTectonic(tex, RUNTIME)
    expect(r.ok).toBe(true)
    expect(r.ms).toBeLessThan(4000)
  }, 60000)

  it('reports the line of a mistake', async () => {
    const r = await compileTectonic('\\documentclass{article}\n\\begin{document}\nHello\n\\nonsensecommand\n\\end{document}', RUNTIME)
    expect(r.ok).toBe(false)
    expect(r.errors[0].line).toBe(4)
  }, 30000)

  it('refuses unsafe documents before running anything', async () => {
    const r = await compileTectonic('\\documentclass{article}\\begin{document}\\input{/etc/passwd}\\end{document}', RUNTIME)
    expect(r.ok).toBe(false)
  }, 30000)

  it('falls back to fetching a package that is not in the shipped cache, instead of failing', async () => {
    const r = await compileTectonic('\\documentclass{article}\n\\usepackage{multirow}\n\\begin{document}x\\end{document}', RUNTIME)
    expect(r.errors).toEqual([])
    expect(r.ok).toBe(true)
  }, 90000)

  it('stops a runaway document', async () => {
    const t0 = Date.now()
    const r = await compileTectonic('\\documentclass{article}\n\\begin{document}\n\\def\\a{\\a\\a}\\a\n\\end{document}', RUNTIME)
    expect(r.ok).toBe(false)
    expect(Date.now() - t0).toBeLessThan(20000)
  }, 40000)
})

describe('the Vercel function', () => {
  const call = async (req: Record<string, unknown>) => {
    const res: { code?: number; body?: unknown; headers: Record<string, string>; status: (c: number) => typeof res; json: (b: unknown) => typeof res; setHeader: (k: string, v: string) => void } = {
      headers: {}, status(c) { this.code = c; return this }, json(b) { this.body = b; return this }, setHeader(k, v) { this.headers[k] = v },
    }
    await handler(req, res)
    return res
  }
  it('refuses without the key, and when no key is configured', async () => {
    process.env.COMPILER_KEY = 'secret'
    expect((await call({ method: 'POST', headers: {}, body: { source: 'x' } })).code).toBe(401)
    expect((await call({ method: 'POST', headers: { 'x-compiler-key': 'wrong' }, body: { source: 'x' } })).code).toBe(401)
    delete process.env.COMPILER_KEY
    expect((await call({ method: 'POST', headers: { 'x-compiler-key': '' }, body: { source: 'x' } })).code).toBe(401)
  })
  it('only answers POST and rejects bad bodies', async () => {
    process.env.COMPILER_KEY = 'secret'
    expect((await call({ method: 'GET', headers: {}, body: {} })).code).toBe(405)
    expect((await call({ method: 'POST', headers: { 'x-compiler-key': 'secret' }, body: {} })).code).toBe(400)
  })
  it.skipIf(!have)('compiles with the right key', async () => {
    process.env.COMPILER_KEY = 'secret'
    const tex = buildLatex(sampleResume(), 'ledger', { paper: 'letter', fontSize: 11, accent: '', boldMetrics: false })
    const r = await call({ method: 'POST', headers: { 'x-compiler-key': 'secret' }, body: { source: tex } })
    expect(r.code).toBe(200)
    expect((r.body as { ok: boolean }).ok).toBe(true)
  }, 60000)
})
