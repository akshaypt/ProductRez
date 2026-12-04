// Email sign-in: the code step (6 boxes, auto-check, errors, resend, done state). Needs a build with a Supabase URL set and mocks the auth endpoints:
//   VITE_SUPABASE_URL=https://fake.supabase.co VITE_SUPABASE_ANON_KEY=x npx vite build --outDir /tmp/dist-auth && npx vite preview --outDir /tmp/dist-auth --port 4180
const { chromium } = require('playwright')
const B = process.env.AUTH_BASE || 'http://localhost:4180'
const D = require('path').join(__dirname, 'out') + '/'; require('fs').mkdirSync(D, { recursive: true })
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++ }
const user = { id: 'u1', aud: 'authenticated', role: 'authenticated', email: 'qa@gmail.com', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' }
const session = { access_token: 'a.b.c', refresh_token: 'r', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, token_type: 'bearer', user }
async function mock(ctx, o = {}) {
  await ctx.route('**/auth/v1/otp**', async (r) => { if (o.delay) await new Promise((x) => setTimeout(x, o.delay)); o.sent?.push(1); return o.rate ? r.fulfill({ status: 429, contentType: 'application/json', body: JSON.stringify({ code: 'over_email_send_rate_limit', msg: 'email rate limit exceeded' }) }) : r.fulfill({ status: 200, contentType: 'application/json', body: '{}' }) })
  await ctx.route('**/auth/v1/verify**', (r) => { const b = r.request().postDataJSON?.() || {}; return b.token === '123456' ? r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(session) }) : r.fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify({ code: 'otp_expired', msg: 'Token has expired or is invalid' }) }) })
  await ctx.route('**/auth/v1/user**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(user) }))
  await ctx.route('**/rest/v1/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '[]' }))
  await ctx.route('**/functions/v1/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{}' }))
}
;(async () => {
  const b = await chromium.launch()
  for (const [w, h, n, mob] of [[1280, 800, 'd', false], [390, 844, 'm', true]]) {
    const c = await b.newContext({ viewport: { width: w, height: h }, hasTouch: mob, colorScheme: 'dark' }); const sent = []; await mock(c, { sent })
    const p = await c.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(String(e)))
    await p.goto(B + '/'); await p.waitForTimeout(1200)
    await p.getByRole('button', { name: /^Sign In$/ }).first().click(); await p.waitForTimeout(400)
    await p.fill('input[type=email]', 'qa@gmail.com')
    await p.getByRole('button', { name: /Email me a code/ }).click()
    await p.waitForSelector('.otp6', { timeout: 5000 })
    ok(await p.locator('.otp6-box').count() === 6, n + ': six code boxes are shown after the email is sent')
    ok(sent.length === 1, n + ': exactly one email was requested')
    ok(/qa@gmail\.com/.test(await p.getByRole('dialog', { name: 'Sign in' }).innerText()), n + ': the sheet says where the code went')
    ok(await p.getByText(/Email shows a code instead|click the sign-in link/i).count() === 0, n + ': the old "email shows a code instead?" wording is gone')
    ok(await p.getByRole('link', { name: /Open Gmail/ }).count() === 1, n + ': a gmail address gets an "Open Gmail" shortcut')
    ok(await p.evaluate(() => document.activeElement?.classList.contains('otp6-in')), n + ': the code field already has focus')
    await p.screenshot({ path: D + `auth-${n}-code.png` })
    // wrong code: checked automatically, error shown, boxes cleared and refocused
    await p.keyboard.type('000000'); await p.waitForTimeout(700)
    ok(/did not work/.test(await p.locator('.auth-status.err').innerText().catch(() => '')), n + ': a wrong code shows a plain error without any click')
    ok(await p.locator('.otp6-box.full').count() === 0, n + ': the boxes clear after a wrong code')
    await p.screenshot({ path: D + `auth-${n}-wrong.png` })
    // the resend link is locked for 30s
    ok(await p.getByRole('button', { name: /Send a new code in \d+s/ }).isDisabled(), n + ': "send a new code" counts down before it can be used')
    // paste the right code
    await p.evaluate(() => { const i = document.querySelector('.otp6-in'); i.focus() })
    await p.keyboard.type('123456'); await p.waitForTimeout(500)
    ok(await p.getByText(/You.re signed in/).count() === 1, n + ': the right code shows "You\'re signed in"')
    await p.screenshot({ path: D + `auth-${n}-done.png` })
    await p.waitForTimeout(1900)
    ok(await p.getByRole('dialog', { name: 'Sign in' }).count() === 0, n + ': the sheet closes by itself afterwards')
    ok(errs.length === 0, n + ': no page errors ' + (errs[0] || ''))
    await c.close()
  }
  // rate limit + slow send (plans are signed-in only, so sign-in starts from the home page)
  {
    const c = await b.newContext({ viewport: { width: 1280, height: 800 }, colorScheme: 'dark' }); await mock(c, { rate: true })
    const p = await c.newPage(); await p.goto(B + '/'); await p.waitForTimeout(1200)
    await p.getByRole('button', { name: /^Sign In$/ }).first().click(); await p.waitForTimeout(400)
    await p.fill('input[type=email]', 'qa@example.com'); await p.getByRole('button', { name: /Email me a code/ }).click(); await p.waitForTimeout(800)
    ok(/lot of sign-in emails/.test(await p.getByRole('dialog', { name: 'Sign in' }).innerText()), 'rate limit: says so in plain words and stays on the email step')
    ok(await p.locator('.otp6').count() === 0, 'rate limit: does not pretend a code was sent')
    await c.close()
  }
  {
    const c = await b.newContext({ viewport: { width: 1280, height: 800 }, colorScheme: 'dark' }); await mock(c, { delay: 6500 })
    const p = await c.newPage(); await p.goto(B + '/'); await p.waitForTimeout(1200)
    await p.getByRole('button', { name: /^Sign In$/ }).first().click(); await p.waitForTimeout(400)
    await p.fill('input[type=email]', 'qa@example.com'); await p.getByRole('button', { name: /Email me a code/ }).click(); await p.waitForTimeout(1000)
    ok(/Sending your code/.test(await p.getByRole('dialog', { name: 'Sign in' }).locator('button[type=submit], .btn.lg').first().innerText()), 'slow send: shows "Sending your code…" at first')
    await p.waitForTimeout(5200)
    ok(/Still sending/.test(await p.getByRole('dialog', { name: 'Sign in' }).locator('button[type=submit], .btn.lg').first().innerText()), 'slow send: says "Still sending…" after a few seconds')
    await p.waitForSelector('.otp6', { timeout: 5000 })
    ok(true, 'slow send: moves on to the code step once the email is sent')
    await p.screenshot({ path: D + 'auth-app-code.png' })
    await c.close()
  }
  await b.close(); console.log(fails ? `\n${fails} FAILED` : '\nALL PASS'); process.exit(fails ? 1 : 0)
})()
