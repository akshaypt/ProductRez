// Vercel function: the visitor's country, as seen by Vercel's edge, signed so the payment functions can trust it.
//   GET /api/geo  ->  { country: "IN", currency: "INR", token: "<payload>.<hmac>" | null }
// Visitors in India pay in rupees and everyone else in US dollars; the country cannot be chosen on the page, only detected.
// GEO_SIGNING_KEY must be the same value here and in Supabase (dev deployments use GEO_SIGNING_KEY_DEV on the Supabase side).
import { createHmac } from 'node:crypto'

const TTL_SECONDS = 2 * 60 * 60

export default function handler(req, res) {
  // per visitor, never cached by the CDN or a shared cache
  res.setHeader('Cache-Control', 'private, no-store')
  res.setHeader('Vary', '*')
  const raw = String(req.headers['x-vercel-ip-country'] || '').toUpperCase()
  const country = /^[A-Z]{2}$/.test(raw) ? raw : 'US'
  const currency = country === 'IN' ? 'INR' : 'USD'
  const key = process.env.GEO_SIGNING_KEY || ''
  let token = null
  if (key) {
    const body = Buffer.from(JSON.stringify({ c: country, exp: Math.floor(Date.now() / 1000) + TTL_SECONDS })).toString('base64url')
    token = `${body}.${createHmac('sha256', key).update(body).digest('hex')}`
  }
  return res.status(200).json({ country, currency, token })
}
