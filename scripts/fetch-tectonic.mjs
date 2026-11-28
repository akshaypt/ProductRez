// Build step for the PDF function (api/compile.mjs): downloads Tectonic, then compiles sample resumes in every template so
// the TeX files they need are cached. Both are shipped inside the function, so compiling at runtime needs no network.
// Best effort: if anything fails the site still builds, and Download PDF falls back to the browser's Save as PDF.
import { spawnSync } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const VERSION = '0.15.0'
const URL_ = `https://github.com/tectonic-typesetting/tectonic/releases/download/tectonic%40${VERSION}/tectonic-${VERSION}-x86_64-unknown-linux-musl.tar.gz`
const root = fileURLToPath(new URL('../tectonic-runtime/', import.meta.url))
const bin = join(root, 'bin', 'tectonic')
const cacheHome = join(root, 'cache')
const log = (m) => console.log(`[tectonic] ${m}`)

async function main() {
  if (process.platform !== 'linux' || process.arch !== 'x64') return log(`skipped: needs linux x64 (this is ${process.platform} ${process.arch})`)
  if (existsSync(join(cacheHome, 'Tectonic', 'urls')) && existsSync(bin)) return log('already prepared')
  rmSync(root, { recursive: true, force: true })
  mkdirSync(join(root, 'bin'), { recursive: true })
  mkdirSync(cacheHome, { recursive: true })

  log(`downloading ${VERSION}`)
  const res = await fetch(URL_, { redirect: 'follow' })
  if (!res.ok) throw new Error(`download failed: ${res.status}`)
  const tgz = join(root, 't.tgz')
  writeFileSync(tgz, Buffer.from(await res.arrayBuffer()))
  const x = spawnSync('tar', ['xzf', tgz, '-C', join(root, 'bin'), 'tectonic'], { stdio: 'inherit' })
  if (x.status !== 0) throw new Error('could not unpack Tectonic')
  rmSync(tgz)
  chmodSync(bin, 0o755)
  log(spawnSync(bin, ['--version'], { encoding: 'utf8' }).stdout.trim())

  // Warm the cache with a document per template (the package set is the same for every option, so one pass each is enough).
  const { TEMPLATES, buildLatex } = await import('../supabase/functions/_shared/latex/index.ts')
  const { adapt } = await import('../services/latex-compiler/tectonic.mjs')
  // Every field carries every special character, so each font style the templates use is fetched (the symbol fonts are separate files).
  const S = ' R&D 100% $5 #1 a_b {x} ~ ^ \\ | \u2013 \u2014 \u2022 \u00b7 \u201cq\u201d \u2019s \u00e9 \u20b9 \u00a9'
  const sample = {
    basics: { name: 'Alex Morgan' + S, headline: 'Senior Product Manager' + S, email: 'alex@example.com', phone: '+1 415 555 0142', location: 'San Francisco, CA' + S, linkedin: 'linkedin.com/in/alex', website: 'alex.example.com' },
    summary: 'Product manager with 8 years of experience.' + S,
    experience: [{ id: '1', company: 'Acme' + S, title: 'Senior Product Manager' + S, location: 'Remote' + S, start: 'Jan 2021', end: 'Present', bullets: ['Grew activation from 38% to 61% in two quarters' + S, 'Cut churn from 5.1% to 3.8% with a 6 week A/B test' + S] }],
    projects: [{ id: '2', name: 'Side project' + S, tag: 'Open source' + S, link: 'example.com', bullets: ['Built and launched an app used by 1,000 people' + S] }],
    education: [{ id: '3', school: 'University' + S, degree: 'B.S. Computer Science' + S, location: 'CA', start: '2014', end: '2018', details: 'GPA 3.9' + S }],
    skills: [{ id: '4', label: 'Product' + S, items: 'Roadmapping, Experimentation' + S }],
    extras: [{ id: '5', title: 'Certifications' + S, items: ['CSPO' + S] }],
  }
  const env = { ...process.env, HOME: root, XDG_CACHE_HOME: cacheHome }
  for (const t of TEMPLATES) {
    for (const o of [{ paper: 'letter', fontSize: 11, boldMetrics: false }, { paper: 'a4', fontSize: 10, boldMetrics: true }]) {
      const dir = join(root, 'warm')
      mkdirSync(dir, { recursive: true })
      writeFileSync(join(dir, 'main.tex'), adapt(buildLatex(sample, t.id, { ...o, accent: t.accentDefault })))
      const r = spawnSync(bin, ['-X', 'compile', '--untrusted', '--outdir', dir, 'main.tex'], { cwd: dir, env, encoding: 'utf8', timeout: 180000 })
      if (r.status !== 0) throw new Error(`warm-up failed for ${t.id}: ${(r.stderr || '').split('\n').filter((l) => /error/.test(l)).slice(0, 3).join(' | ')}`)
      log(`warmed ${t.id} ${o.paper}`)
    }
  }
  rmSync(join(root, 'warm'), { recursive: true, force: true })
  log('ready')
}

main().catch((e) => {
  console.warn(`[tectonic] WARNING: ${e.message}. The site will still build; Download PDF will use the browser's Save as PDF.`)
  rmSync(root, { recursive: true, force: true })
})
