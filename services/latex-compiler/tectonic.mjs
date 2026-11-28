// Compiles one LaTeX document to PDF with Tectonic (a single static TeX program), fully offline from a pre-filled cache.
// Used by the Vercel function in api/compile.mjs. Same checks and same answer shape as compile.mjs (the pdfTeX version).
import { spawn } from 'node:child_process'
import { access, cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { check, LIMITS } from './compile.mjs'

/** The runtime folder holds bin/tectonic and cache/Tectonic. The shipped copy is read-only, so use a copy in the temp folder. */
const prepared = new Map()
export function prepare(runtimeDir) {
  if (!prepared.has(runtimeDir)) {
    prepared.set(runtimeDir, (async () => {
      const root = join(tmpdir(), 'tectonic-home')
      const dest = join(root, 'Tectonic')
      try { await access(join(dest, 'urls')) } catch { await cp(join(runtimeDir, 'cache', 'Tectonic'), dest, { recursive: true }) }
      return root
    })().catch((e) => { prepared.delete(runtimeDir); throw e }))
  }
  return prepared.get(runtimeDir)
}

/** The two pdfTeX-only lines that ask for a Unicode text layer. Tectonic's engine writes that mapping by itself. Replaced, not removed, so line numbers stay right. */
export const adapt = (src) => src
  .replace(/^[^\n%]*\\input\{glyphtounicode\}.*$/gm, '%')
  .replace(/^[^\n%]*\\pdfgentounicode\s*=\s*1.*$/gm, '%')
  // The PDF title and author are not what an ATS reads, and hyperref's conversion of unusual characters can fail on this engine.
  .replace(/^(\\usepackage)\[hidelinks,.*\](\{hyperref\})\s*$/gm, '$1[hidelinks]$2')

/** Tectonic prints `error: main.tex:LINE: message`. */
export function parse(out) {
  const errors = []
  const warnings = []
  for (const raw of out.split('\n')) {
    const l = raw.trim()
    const m = l.match(/^error: (?:.*\/)?main\.tex:(\d+): (.*)$/)
    if (m) { errors.push({ line: Number(m[1]), message: m[2].trim(), context: '' }); continue }
    if (/^error: halted on potentially-recoverable error/.test(l)) continue
    const nf = l.match(/^error: .*?(?:cannot find|not found|failed to find)[^"]*"?([^"\s]+)/i) || l.match(/^error: .*can't find file `([^']+)'/)
    if (nf) { errors.push({ line: null, message: `The package or file "${nf[1]}" is not available here.`, context: '' }); continue }
    if (l.startsWith('error:')) errors.push({ line: null, message: l.replace(/^error:\s*/, '').slice(0, 200), context: '' })
    else if (/^warning: /.test(l)) warnings.push(l.replace(/^warning:\s*/, '').slice(0, 200))
  }
  const seen = new Set()
  return { errors: errors.filter((e) => (seen.has(e.message + e.line) ? false : seen.add(e.message + e.line))).slice(0, 12), warnings: [...new Set(warnings)].slice(0, 8) }
}

function run(bin, args, cwd, env, ms) {
  return new Promise((resolve) => {
    const child = spawn(bin, args, { cwd, env, detached: true, stdio: ['ignore', 'pipe', 'pipe'] })
    let out = ''
    const cap = (d) => { if (out.length < 400_000) out += d.toString('utf8') }
    child.stdout.on('data', cap)
    child.stderr.on('data', cap)
    let killed = false
    const timer = setTimeout(() => { killed = true; try { process.kill(-child.pid, 'SIGKILL') } catch {} }, ms)
    child.on('close', (code) => { clearTimeout(timer); resolve({ code, out, killed }) })
    child.on('error', (e) => { clearTimeout(timer); resolve({ code: -1, out: String(e), killed: false, spawnError: true }) })
  })
}

export async function compileTectonic(source, runtimeDir) {
  const started = Date.now()
  const why = check(source)
  if (why) return { ok: false, errors: [{ line: null, message: why, context: '' }], warnings: [], ms: 0 }
  const bin = join(runtimeDir, 'bin', 'tectonic')
  try { await access(bin) } catch { return { ok: false, unavailable: true, errors: [{ line: null, message: 'The PDF engine is not installed here.', context: '' }], warnings: [], ms: 0 } }

  const home = await prepare(runtimeDir)
  const dir = await mkdtemp(join(tmpdir(), 'tex-'))
  try {
    await writeFile(join(dir, 'main.tex'), adapt(source))
    // --only-cached: never touch the network. --untrusted: no shell escape and no reading or writing outside the working folder.
    const env = { PATH: process.env.PATH ?? '/usr/bin', HOME: dir, XDG_CACHE_HOME: home, TECTONIC_CACHE_DIR: join(home, 'Tectonic') }
    let r = await run(bin, ['-X', 'compile', '--only-cached', '--untrusted', '--keep-logs', '--outdir', dir, 'main.tex'], dir, env, LIMITS.seconds * 1000)
    // A file or font that was not in the shipped cache: try once more with the network allowed (slower; the copy in the temp folder keeps what it fetches).
    if (r.code !== 0 && !r.killed && /not loadable|not found|cannot find|can't find|failed to find|only-cached|not in the cache|no such file/i.test(r.out)) {
      const left = Math.max(5000, LIMITS.onlineSeconds * 1000 - (Date.now() - started))
      r = await run(bin, ['-X', 'compile', '--untrusted', '--keep-logs', '--outdir', dir, 'main.tex'], dir, env, left)
    }
    if (r.spawnError) return { ok: false, unavailable: true, errors: [{ line: null, message: 'The PDF engine could not start here.', context: '' }], warnings: [], ms: Date.now() - started }
    if (r.killed) return { ok: false, errors: [{ line: null, message: 'Compiling took too long and was stopped. Check for a loop or a very large document.', context: '' }], warnings: [], ms: Date.now() - started }
    const { errors, warnings } = parse(r.out)
    const pdf = await readFile(join(dir, 'main.pdf')).catch(() => null)
    if (!pdf || r.code !== 0 || errors.length) return { ok: false, errors: errors.length ? errors : [{ line: null, message: 'The document did not compile.', context: '' }], warnings, ms: Date.now() - started }
    if (pdf.length > LIMITS.pdfBytes) return { ok: false, errors: [{ line: null, message: 'The PDF is too large.', context: '' }], warnings, ms: Date.now() - started }
    const log = await readFile(join(dir, 'main.log'), 'utf8').catch(() => '')
    const pages = Number((log.match(/Output written on .*?\((\d+) pages?/) || [])[1]) || null
    return { ok: true, pdf: pdf.toString('base64'), pages, errors: [], warnings, ms: Date.now() - started }
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => {})
  }
}
