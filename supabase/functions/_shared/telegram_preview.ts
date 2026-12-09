// @ts-nocheck - local preview only: deno run --allow-read supabase/functions/_shared/telegram_preview.ts rows.json india
import { buildMessage, pickJobs } from './telegram.ts'
const [file, market] = Deno.args
const rows = JSON.parse(await Deno.readTextFile(file))
console.log(buildMessage(pickJobs(rows, market, 5), market, '2026-12-10'))
