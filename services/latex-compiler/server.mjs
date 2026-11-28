// A small HTTP wrapper around compile(). Only our own edge function calls it, with a shared key.
//   POST /compile   { "source": "\\documentclass..." }  ->  { ok, pdf (base64), pages, errors[], warnings[], ms }
//   GET  /health
import { createServer } from 'node:http'
import { timingSafeEqual } from 'node:crypto'
import { compile, LIMITS } from './compile.mjs'

const PORT = Number(process.env.PORT || 8080)
const KEY = process.env.COMPILER_KEY || ''
const MAX_PARALLEL = Number(process.env.MAX_PARALLEL || 3)
let running = 0

// Development only: lets a page on another local port call the compiler directly.
const DEV_CORS = process.env.DEV_CORS === '1'
const cors = DEV_CORS ? { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'content-type, x-compiler-key', 'access-control-allow-methods': 'POST, GET, OPTIONS' } : {}

const send = (res, status, body) => {
  const s = JSON.stringify(body)
  res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store', ...cors })
  res.end(s)
}
const authorised = (req) => {
  if (!KEY) return false // refuse to run open
  const got = Buffer.from(String(req.headers['x-compiler-key'] || ''))
  const want = Buffer.from(KEY)
  return got.length === want.length && timingSafeEqual(got, want)
}

createServer(async (req, res) => {
  if (req.method === 'OPTIONS') { res.writeHead(DEV_CORS ? 204 : 405, cors); return res.end() }
  if (req.method === 'GET' && req.url === '/health') return send(res, 200, { ok: true, configured: !!KEY })
  if (req.method !== 'POST' || req.url !== '/compile') return send(res, 404, { ok: false, errors: [{ line: null, message: 'Not found.' }] })
  if (!authorised(req)) return send(res, 401, { ok: false, errors: [{ line: null, message: 'Unauthorised.' }] })
  if (running >= MAX_PARALLEL) return send(res, 503, { ok: false, busy: true, errors: [{ line: null, message: 'The compiler is busy. Try again in a moment.' }] })

  let body = ''
  let tooBig = false
  req.on('data', (c) => { body += c; if (body.length > LIMITS.sourceBytes * 2) { tooBig = true; req.destroy() } })
  req.on('close', () => {})
  req.on('end', async () => {
    if (tooBig) return
    let source
    try { source = JSON.parse(body).source } catch { return send(res, 400, { ok: false, errors: [{ line: null, message: 'Bad request.' }] }) }
    running++
    try { send(res, 200, await compile(source)) } catch (e) { send(res, 500, { ok: false, errors: [{ line: null, message: 'The compiler failed. Please try again.' }] }) } finally { running-- }
  })
}).listen(PORT, () => console.log(`latex-compiler listening on ${PORT}`))
