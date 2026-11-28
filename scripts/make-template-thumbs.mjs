// Renders one thumbnail per resume template into public/templates/ from the real LaTeX, so the gallery shows exactly the PDF
// a person will download. Re-run after changing a template:   node scripts/make-template-thumbs.mjs
// Needs: the Tectonic runtime (node scripts/fetch-tectonic.mjs) and poppler's pdftoppm on PATH.
import { spawnSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const bin = join(root, 'tectonic-runtime', 'bin', 'tectonic')
const home = join(root, 'tectonic-runtime', 'cache')
const out = join(root, 'public', 'templates')
const work = join(root, 'tectonic-runtime', 'thumbs')
mkdirSync(out, { recursive: true })
mkdirSync(work, { recursive: true })

const { TEMPLATES, buildLatex } = await import('../supabase/functions/_shared/latex/index.ts')
const { adapt } = await import('../services/latex-compiler/tectonic.mjs')
// A few templates show the Indian sample, so Indian users see something that looks like their own resume.
// (Regenerate the JSON files with the sampleResume() function in src/lib/resume.ts if the samples change.)
const INDIAN = new Set(['signature', 'launchpad', 'roadmap'])
const samples = { us: JSON.parse(readFileSync(join(root, 'scripts', 'sample-resume-us.json'), 'utf8')), in: JSON.parse(readFileSync(join(root, 'scripts', 'sample-resume-in.json'), 'utf8')) }

for (const t of TEMPLATES) {
  const dir = join(work, t.id)
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, 'main.tex'), adapt(buildLatex(samples[INDIAN.has(t.id) ? 'in' : 'us'], t.id, { paper: 'letter', fontSize: t.fontSize, accent: t.accentDefault, boldMetrics: false })))
  const r = spawnSync(bin, ['-X', 'compile', '--untrusted', '--outdir', dir, 'main.tex'], { cwd: dir, env: { ...process.env, HOME: dir, XDG_CACHE_HOME: home }, encoding: 'utf8' })
  if (r.status !== 0) throw new Error(`${t.id}: ${r.stderr}`)
  // 72 dpi on a 8.5 inch page is 612 px wide: sharp enough for a gallery card shown at about 300 px (2x screens).
  const p = spawnSync('pdftoppm', ['-r', '72', '-png', '-f', '1', '-l', '1', '-singlefile', join(dir, 'main.pdf'), join(out, t.id)], { encoding: 'utf8' })
  if (p.status !== 0) throw new Error(`${t.id}: pdftoppm failed ${p.stderr}`)
  console.log('wrote', `public/templates/${t.id}.png`)
}
