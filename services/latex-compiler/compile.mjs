// Compiles one LaTeX document to PDF with a real pdfTeX, the way Overleaf's compile service does,
// but for a single resume file. Nothing here talks to the network or the database.
import { spawn } from 'node:child_process'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

export const LIMITS = { sourceBytes: 120_000, pdfBytes: 5_000_000, seconds: 12, passes: 2, onlineSeconds: 25 }

// Things a resume never needs and that can read or write files, run programs or hang the compiler.
const DENIED = [
  [/\\write\s*18|\\immediate\s*\\write|\\openout|\\openin|\\read\b|\\newread|\\newwrite/, 'File access commands are not allowed.'],
  [/\\usepackage(\[[^\]]*\])?\{[^}]*\b(shellesc|minted|pythontex|catchfile|verbatimbox|filecontents|epstopdf|pdfpages|attachfile|embedfile|luacode|runsystem)\b[^}]*\}/, 'That package is not available.'],
  [/\\(input|include|InputIfFileExists)\s*\{?\s*(\/|\.\.|~|\|)/, 'Reading files outside the resume is not allowed.'],
  [/\\(input|include)\s*\{(?!glyphtounicode\})/, 'Only \\input{glyphtounicode} is available.'],
  [/\\directlua|\\luaexec|\\ShellEscape|\\pdfshellescape/, 'Scripting commands are not allowed.'],
  [/\\catcode\s*`?\\?\|?\s*=\s*0\b/, 'Changing escape characters is not allowed.'],
]

export function check(source) {
  if (typeof source !== 'string' || !source.trim()) return 'The document is empty.'
  if (Buffer.byteLength(source) > LIMITS.sourceBytes) return 'The document is too large for a resume.'
  if (!/\\documentclass/.test(source) || !/\\begin\{document\}/.test(source)) return 'A document needs \\documentclass and \\begin{document}.'
  for (const [re, msg] of DENIED) if (re.test(source)) return msg
  return null
}

/** Pulls `./main.tex:LINE: message` errors out of a -file-line-error log, plus the TeX "l.NN" context line. */
export function parseLog(log) {
  const errors = []
  const lines = log.split('\n')
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(/^(?:.*\/)?main\.tex:(\d+):\s*(.*)$/)
    if (m && !m[2].startsWith('==>')) {
      let msg = m[2].trim()
      // The next lines often carry a hint ("Try typing  <return>..." or the offending text).
      const ctx = (lines[i + 1] || '').trim()
      errors.push({ line: Number(m[1]), message: msg, context: ctx.startsWith('l.') ? ctx.replace(/^l\.\d+\s*/, '') : '' })
      continue
    }
    if (m) continue
    const f = lines[i].match(/^! (LaTeX Error: File `([^']+)' not found\.)/)
    if (f) errors.push({ line: null, message: `The package or file "${f[2]}" is not available here.`, context: '' })
    else if (/^! Emergency stop|^! Fatal error|^! TeX capacity exceeded/.test(lines[i])) errors.push({ line: null, message: lines[i].replace(/^! /, ''), context: '' })
  }
  const warnings = []
  for (const l of lines) {
    if (/^(LaTeX|Package \w+) Warning:/.test(l)) warnings.push(l.replace(/\s+/g, ' ').slice(0, 220))
    else if (/^Overfull \\hbox/.test(l)) warnings.push('A line is too wide and runs past the margin.')
  }
  // Keep a stable, short list.
  const seen = new Set()
  return { errors: errors.filter((e) => (seen.has(e.message + e.line) ? false : seen.add(e.message + e.line))).slice(0, 12), warnings: [...new Set(warnings)].slice(0, 8) }
}

function run(cwd, args, ms) {
  return new Promise((resolve) => {
    const child = spawn('pdflatex', args, {
      cwd,
      detached: true,
      env: {
        PATH: process.env.PATH,
        HOME: cwd,
        // Paranoid file access: only files in the working directory and the TeX tree; no shell escape.
        openin_any: 'p', openout_any: 'p', shell_escape: 'f', TEXMFOUTPUT: cwd,
        max_print_line: '200', error_line: '120', half_error_line: '80',
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    let out = ''
    const cap = (d) => { if (out.length < 400_000) out += d.toString('utf8') }
    child.stdout.on('data', cap)
    child.stderr.on('data', cap)
    let killed = false
    const timer = setTimeout(() => { killed = true; try { process.kill(-child.pid, 'SIGKILL') } catch {} }, ms)
    child.on('close', (code) => { clearTimeout(timer); resolve({ code, out, killed }) })
    child.on('error', (e) => { clearTimeout(timer); resolve({ code: -1, out: String(e), killed: false }) })
  })
}

export async function compile(source) {
  const started = Date.now()
  const why = check(source)
  if (why) return { ok: false, errors: [{ line: null, message: why, context: '' }], warnings: [], ms: Date.now() - started }

  const dir = await mkdtemp(join(tmpdir(), 'tex-'))
  try {
    await writeFile(join(dir, 'main.tex'), source)
    const args = ['-interaction=nonstopmode', '-halt-on-error', '-file-line-error', '-no-shell-escape', '-output-directory', dir, 'main.tex']
    let log = ''
    let timedOut = false
    for (let pass = 1; pass <= LIMITS.passes; pass++) {
      const left = LIMITS.seconds * 1000 - (Date.now() - started)
      if (left <= 0) { timedOut = true; break }
      const r = await run(dir, args, left)
      if (r.killed) { timedOut = true; break }
      log = await readFile(join(dir, 'main.log'), 'utf8').catch(() => r.out)
      if (r.code !== 0) break
      // A second pass only when TeX asked for it (page counts, hyperlinks, bookmarks).
      if (!/Rerun to get|Label\(s\) may have changed|LastPage|\.bkm|\\@@LastPage/.test(log) && pass === 1 && !/lastpage|bookmark/.test(source)) break
    }
    if (timedOut) return { ok: false, errors: [{ line: null, message: 'Compiling took too long and was stopped. Check for a loop or a very large document.', context: '' }], warnings: [], ms: Date.now() - started }
    const { errors, warnings } = parseLog(log)
    const pdf = await readFile(join(dir, 'main.pdf')).catch(() => null)
    if (!pdf || errors.length) return { ok: false, errors: errors.length ? errors : [{ line: null, message: 'The document did not compile.', context: '' }], warnings, ms: Date.now() - started }
    if (pdf.length > LIMITS.pdfBytes) return { ok: false, errors: [{ line: null, message: 'The PDF is too large.', context: '' }], warnings, ms: Date.now() - started }
    const pages = (log.match(/Output written on (?:.*\/)?main\.pdf \((\d+) page/) || [])[1]
    return { ok: true, pdf: pdf.toString('base64'), pages: pages ? Number(pages) : null, errors: [], warnings, ms: Date.now() - started }
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => {})
  }
}
