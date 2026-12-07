import type { Api } from '../types'
import { createSupabaseApi } from './supabase'

let instance: Api | null = null
let pending: Promise<Api> | null = null

/**
 * Backend selection happens at build time. When Supabase env vars are present the demo adapter
 * (and the bundled sample data) is dead-code-eliminated, so paid content never ships in the client.
 */
export function getApi(): Promise<Api> {
  if (instance) return Promise.resolve(instance)
  pending ??= (async () => {
    if (!__DEMO__) {
      instance = createSupabaseApi()
    } else {
      const { createLocalApi } = await import('./local')
      const api = createLocalApi()
      // Demo builds only: pr.demo.lag (ms) delays every call, to see what a page shows while it waits on a real network.
      let lag = 0
      try { lag = Number(localStorage.getItem('pr.demo.lag')) || 0 } catch { /* blocked */ }
      instance = !lag ? api : new Proxy(api, {
        get(t, k) {
          const v = (t as unknown as Record<string | symbol, unknown>)[k]
          if (typeof v !== 'function' || k === 'onAuthChange') return v
          return async (...a: unknown[]) => { await new Promise((r) => setTimeout(r, lag)); return (v as (...x: unknown[]) => unknown).apply(t, a) }
        },
      })
    }
    return instance
  })()
  return pending
}
