// Vercel function: LaTeX in, PDF out, using Tectonic bundled by scripts/fetch-tectonic.mjs.
// Only the compile-latex edge function calls this (with the shared key), after it has checked sign-in and Pro.
//   POST /api/compile   headers: x-compiler-key    body: { "source": "\\documentclass..." }
import { timingSafeEqual } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { compileTectonic } from '../services/latex-compiler/tectonic.mjs'

const RUNTIME = fileURLToPath(new URL('../tectonic-runtime/', import.meta.url))

const same = (a, b) => {
  const x = Buffer.from(String(a ?? ''))
  const y = Buffer.from(String(b ?? ''))
  return x.length === y.length && timingSafeEqual(x, y)
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store')
  const key = process.env.COMPILER_KEY || ''
  if (req.method !== 'POST') return res.status(405).json({ ok: false, errors: [{ line: null, message: 'Use POST.' }] })
  if (!key || !same(req.headers['x-compiler-key'], key)) return res.status(401).json({ ok: false, errors: [{ line: null, message: 'Unauthorised.' }] })
  const source = typeof req.body === 'string' ? (() => { try { return JSON.parse(req.body).source } catch { return undefined } })() : req.body?.source
  if (typeof source !== 'string') return res.status(400).json({ ok: false, errors: [{ line: null, message: 'Bad request.' }] })
  try {
    const out = await compileTectonic(source, RUNTIME)
    return res.status(200).json(out)
  } catch {
    return res.status(500).json({ ok: false, errors: [{ line: null, message: 'The compiler failed. Please try again.' }] })
  }
}
