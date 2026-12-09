// @ts-nocheck - Deno runtime
// Run: deno test supabase/functions/_shared/telegram_test.ts
import { buildMessage, pickJobs, salaryText, shortLocation } from './telegram.ts'

const ok = (c: boolean, m: string) => { if (!c) throw new Error(m) }
const job = (o = {}) => ({ id: 'x', title: 'Senior Product Manager', company: 'Acme', location: 'Bengaluru, Karnataka, India', work_mode: 'hybrid', url: 'https://boards.greenhouse.io/acme/1', salary_min: null, salary_max: null, salary_currency: null, ...o })

Deno.test('shortLocation keeps the first place only', () => {
  ok(shortLocation('San Francisco, CA • New York, NY • United States') === 'San Francisco, CA', 'bullet list')
  ok(shortLocation(null) === '', 'null')
})

Deno.test('salaryText', () => {
  ok(salaryText(job({ salary_min: '169', salary_max: '303', salary_currency: 'USD' })) === '$169k to $303k', 'range')
  ok(salaryText(job()) === '', 'none')
  ok(salaryText(job({ salary_min: 20, salary_max: 30, salary_currency: 'INR' })) === '', 'non-USD hidden')
})

Deno.test('pickJobs: one per company, employer links first, salary first for US', () => {
  const rows = [
    job({ id: 'a', company: 'Agg', url: 'https://himalayas.app/x' }),
    job({ id: 'b', company: 'B' }),
    job({ id: 'b2', company: 'b ' }),
    job({ id: 'c', company: 'C', salary_min: 150, salary_max: 200, salary_currency: 'USD' }),
    job({ id: 'd', company: 'D', url: 'http://insecure' }),
    job({ id: 'e', company: 'E', url: 'https://docs.google.com/forms/d/e/x/viewform' }),
    job({ id: 'f', company: 'F', url: 'https://forms.gle/abc' }),
  ]
  const us = pickJobs(rows, 'us', 5).map((j) => j.id)
  ok(JSON.stringify(us) === JSON.stringify(['c', 'b', 'a']), `us order ${us}`)
  ok(pickJobs(rows, 'india', 1)[0].id === 'b', 'india keeps freshness order')
})

Deno.test('buildMessage follows the brand rules', () => {
  const m = buildMessage([job({ title: 'PM — Growth <Ads>', salary_min: 150, salary_max: 200, salary_currency: 'USD' })], 'us', '2026-12-10')
  ok(!/[–—]/.test(m), 'no em or en dashes')
  ok(m.includes('&lt;Ads&gt;'), 'html escaped')
  ok(m.includes('10 Dec'), 'date label')
  ok(m.includes('utm_source=telegram') && m.includes('utm_content=2026-12-10-tg-us'), 'tracked link')
  ok(m.includes('base salary as posted'), 'salary note')
  ok(!/₹|price|offer|discount/i.test(m), 'no prices or offers')
  ok(m.length < 4096, 'within Telegram limit')
})
