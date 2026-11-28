import { execSync } from 'node:child_process'
import { describe, expect, it } from 'vitest'
// @ts-expect-error plain ESM module with no types
import { check, compile, parseLog } from '../services/latex-compiler/compile.mjs'
import { buildLatex, TEMPLATES } from '@latex'
import { sampleResume } from '../src/lib/resume'

const haveTex = (() => { try { execSync('pdflatex --version', { stdio: 'ignore' }); return true } catch { return false } })()
const real = haveTex ? describe : describe.skip

// The package set of a typical hand-written, ATS-friendly resume, with no personal data.
const OVERLEAF_STYLE = String.raw`\documentclass[letterpaper,11pt]{article}
\usepackage[empty]{fullpage}
\usepackage{titlesec}
\usepackage{enumitem}
\usepackage[hidelinks]{hyperref}
\usepackage{fancyhdr}
\usepackage{fontawesome5}
\usepackage{bookmark}
\usepackage{lastpage}
\usepackage{setspace}
\usepackage{CormorantGaramond}
\usepackage{charter}
\usepackage{xcolor}
\definecolor{accentTitle}{HTML}{0e6e55}
\pagestyle{fancy}\fancyhf{}
\input{glyphtounicode}
\pdfgentounicode=1
\titleformat{\section}{\color{accentTitle}\large\bfseries}{}{0em}{}[\titlerule]
\begin{document}
\section{Experience}
\textbf{Senior Product Manager - Acme}\hfill 2024 - Present
\begin{itemize}[itemsep=-2px]
  \item Grew conversion 2.7x (2.1\% to 5.7\%) across apps.
\end{itemize}
\end{document}`

describe('check (runs without TeX)', () => {
  it('rejects empty and non-documents', () => {
    expect(check('')).toMatch(/empty/i)
    expect(check('hello')).toMatch(/documentclass/)
  })
  it('rejects file access, shell and scripting commands', () => {
    const wrap = (b: string) => `\\documentclass{article}\\begin{document}${b}\\end{document}`
    for (const bad of ['\\immediate\\write18{ls}', '\\openout3=x', '\\input{/etc/passwd}', '\\input{../secret}', '\\input{other}', '\\directlua{os.execute("ls")}', '\\openin5=x']) {
      expect(check(wrap(bad)), bad).toBeTruthy()
    }
    expect(check('\\documentclass{article}\\usepackage{shellesc}\\begin{document}x\\end{document}')).toBeTruthy()
  })
  it('allows the glyphtounicode input that ATS-friendly resumes use', () => {
    expect(check(OVERLEAF_STYLE)).toBeNull()
  })
})

describe('parseLog', () => {
  it('reads file:line:message errors with the offending text', () => {
    const log = './main.tex:12: Undefined control sequence.\nl.12 \\foo\n bar\n'
    const r = parseLog(log)
    expect(r.errors[0]).toMatchObject({ line: 12, message: 'Undefined control sequence.', context: '\\foo' })
  })
  it('explains a missing package', () => {
    const r = parseLog('! LaTeX Error: File `nonsense.sty\' not found.\n')
    expect(r.errors[0].message).toMatch(/nonsense\.sty.*not available/)
  })
})

real('compile (real pdfTeX)', () => {
  it('compiles a resume written the way people write them on Overleaf', async () => {
    const r = await compile(OVERLEAF_STYLE)
    expect(r.errors).toEqual([])
    expect(r.ok).toBe(true)
    expect(Buffer.from(r.pdf, 'base64').subarray(0, 4).toString()).toBe('%PDF')
    expect(r.pages).toBe(1)
  }, 30000)

  it('compiles every ProductRez template', async () => {
    for (const t of TEMPLATES) {
      const tex = buildLatex(sampleResume(), t.id, { paper: 'letter', fontSize: t.fontSize, accent: t.accentDefault, boldMetrics: false })
      const r = await compile(tex)
      expect(r.errors, t.id).toEqual([])
      expect(r.ok, t.id).toBe(true)
    }
  }, 120000)

  it('reports the line of a mistake', async () => {
    const r = await compile('\\documentclass{article}\n\\begin{document}\nHello\n\\nonsensecommand\n\\end{document}')
    expect(r.ok).toBe(false)
    expect(r.errors[0].line).toBe(4)
    expect(r.errors[0].message).toMatch(/Undefined control sequence/)
  }, 30000)

  it('refuses to read files outside the resume even if the check were bypassed', async () => {
    const r = await compile('\\documentclass{article}\n\\begin{document}\n\\input{/etc/passwd}\n\\end{document}')
    expect(r.ok).toBe(false)
  }, 30000)

  it('stops a runaway document', async () => {
    const t0 = Date.now()
    const r = await compile('\\documentclass{article}\n\\begin{document}\n\\def\\a{\\a\\a}\\a\n\\end{document}')
    expect(r.ok).toBe(false)
    expect(Date.now() - t0).toBeLessThan(20000)
  }, 30000)
})
