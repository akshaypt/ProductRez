// Draws the PNG brand assets from the brand SVG (public/favicon.svg is productrez-icon.svg from the brand handover):
//   public/icons/icon-192.png, icon-512.png, icon-maskable-512.png, apple-touch-icon.png and public/og.png (the share preview).
// Re-run after the logo changes:   node scripts/make-brand-assets.mjs     (needs Playwright's Chromium)
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

const require = createRequire(import.meta.url)
let chromium
try { ({ chromium } = require('playwright')) } catch { ({ chromium } = require('/opt/node-tools/node_modules/playwright')) }
const root = fileURLToPath(new URL('../', import.meta.url))
const icon = readFileSync(root + 'public/favicon.svg', 'utf8')
const logoSrc = readFileSync(root + 'src/components/Logo.tsx', 'utf8')
const word = { product: logoSrc.match(/WORD_PRODUCT = '([^']+)'/)[1], rez: logoSrc.match(/WORD_REZ = '([^']+)'/)[1] }

// Maskable and Apple icons are square and full-bleed: the phone rounds them. Same shapes, no rounded container, no border.
const fullBleed = icon.replace('rx="34"', 'rx="0"').replace(/<rect x="1" y="1"[^>]*\/>/, '')
const sized = (svg, px) => svg.replace('width="128" height="128"', `width="${px}" height="${px}"`)

const b = await chromium.launch()
const page = await b.newPage({ deviceScaleFactor: 1 })
async function png(svg, px, file) {
  await page.setViewportSize({ width: px, height: px })
  await page.setContent(`<body style="margin:0;background:transparent">${sized(svg, px)}</body>`)
  await page.screenshot({ path: root + file, omitBackground: true, clip: { x: 0, y: 0, width: px, height: px } })
  console.log('wrote', file)
}
await png(icon, 192, 'public/icons/icon-192.png')
await png(icon, 512, 'public/icons/icon-512.png')
await png(fullBleed, 512, 'public/icons/icon-maskable-512.png')
await png(fullBleed, 180, 'public/icons/apple-touch-icon.png')

// Share preview, 1200 x 630
const arc = (a0, a1, r, c) => {
  const p = (a) => [c + r * Math.cos((Math.PI * a) / 180), c + r * Math.sin((Math.PI * a) / 180)]
  const [x0, y0] = p(a0), [x1, y1] = p(a1)
  return `M${x0.toFixed(1)} ${y0.toFixed(1)}A${r} ${r} 0 0 1 ${x1.toFixed(1)} ${y1.toFixed(1)}`
}
const og = `<!doctype html><html><body style="margin:0;width:1200px;height:630px;overflow:hidden;background:radial-gradient(ellipse at 80% 8%, #262626 0%, #0b0b0b 38%, #000 70%);font-family:Inter,'Inter Variable',sans-serif;color:#fff;position:relative">
  <div style="position:absolute;left:72px;top:60px;display:flex;align-items:center;gap:18px">
    <div style="width:64px;height:64px">${sized(icon, 64)}</div>
    <svg height="${64 * 0.8}" width="${(64 * 0.8 * 112) / 24}" viewBox="42 9.25 112 24"><path d="${word.product}" fill="#fafafa"/><path d="${word.rez}" fill="#fc8019"/></svg>
  </div>
  <div style="position:absolute;left:72px;top:196px;font-size:84px;font-weight:800;letter-spacing:-0.03em;line-height:1.08">The resume<br>workspace for<br><span style="color:#8d8d8d">product managers</span></div>
  <div style="position:absolute;left:72px;top:528px;font-size:27px;color:#cfcfcf;letter-spacing:-0.005em">Score · ATS-safe LaTeX writer · Fresh jobs · Learn</div>
  <div style="position:absolute;left:876px;top:322px;width:252px;height:252px;border-radius:28px;background:#0f0f10;border:1px solid #232326">
    <svg width="252" height="252" viewBox="0 0 252 252" fill="none" stroke-linecap="round" stroke-width="15">
      <path d="${arc(180, 232, 88, 126)}" stroke="#ff6060"/><path d="${arc(238, 302, 88, 126)}" stroke="#ffb021"/><path d="${arc(308, 360, 88, 126)}" stroke="#34d399"/>
      <text x="126" y="146" text-anchor="middle" font-size="58" font-weight="700" fill="#fff" stroke="none" font-family="Inter,sans-serif">92</text>
    </svg>
  </div>
</body></html>`
await page.setViewportSize({ width: 1200, height: 630 })
await page.setContent(og)
await page.waitForTimeout(300)
await page.screenshot({ path: root + 'public/og.png', clip: { x: 0, y: 0, width: 1200, height: 630 } })
console.log('wrote public/og.png')
await b.close()
