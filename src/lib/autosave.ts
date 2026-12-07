/**
 * Autosave for documents edited as you type, the way Google Docs, Notion and Overleaf do it:
 * - the device copy is written on every change (free, instant, survives a closed tab);
 * - the account copy is sent once the person pauses (`idleMs`), or at least every `maxWaitMs` while they keep typing;
 * - nothing is sent when the content is the same as the last copy the server has (a tap, a focus, an undo back);
 * - one request at a time: changes made while one is in flight go in the next;
 * - `flush()` sends at once (tab hidden, page closing, switching documents);
 * - a failed send retries with backoff; the device copy keeps the work safe meanwhile.
 */
export type SaveStatus = 'saved' | 'saving' | 'error'

export interface Saver<T> {
  /** Record the latest content. Cheap: call on every change. */
  change(doc: T): void
  /** Send now if anything is unsent. */
  flush(): Promise<void>
  /** Treat this content as already on the server (a document just opened). */
  reset(doc: T | null): void
  dispose(): void
}

export function createSaver<T>(opts: {
  save: (doc: T) => Promise<void>
  /** What counts as a change: two docs with the same key are the same content. */
  key: (doc: T) => string
  onStatus?: (s: SaveStatus) => void
  idleMs?: number
  maxWaitMs?: number
  retryMs?: number[]
}): Saver<T> {
  const idleMs = opts.idleMs ?? 2500
  const maxWaitMs = opts.maxWaitMs ?? 20000
  const retry = opts.retryMs ?? [5000, 15000, 60000]
  let latest: T | null = null
  let savedKey: string | null = null
  let firstUnsentAt = 0
  let timer: ReturnType<typeof setTimeout> | undefined
  let inFlight: Promise<void> | null = null
  let failures = 0
  let disposed = false
  let status: SaveStatus = 'saved'
  const setStatus = (s: SaveStatus) => { if (s !== status) { status = s; opts.onStatus?.(s) } }

  const dirty = () => latest !== null && opts.key(latest) !== savedKey
  const schedule = (ms: number) => { clearTimeout(timer); timer = setTimeout(() => void send(), ms) }

  async function send(): Promise<void> {
    clearTimeout(timer)
    if (disposed || !dirty()) return
    if (inFlight) { await inFlight; return send() }
    const doc = latest as T
    const k = opts.key(doc)
    setStatus('saving')
    inFlight = opts.save(doc).then(
      () => { savedKey = k; failures = 0; firstUnsentAt = 0 },
      () => { failures++ },
    )
    await inFlight
    inFlight = null
    if (disposed) return
    if (savedKey !== k) {
      setStatus('error')
      schedule(retry[Math.min(failures - 1, retry.length - 1)])
      return
    }
    if (dirty()) { firstUnsentAt = Date.now(); schedule(idleMs) } // typed more while it was sending
    else setStatus('saved')
  }

  return {
    change(doc) {
      latest = doc
      if (!dirty()) { clearTimeout(timer); if (!inFlight && status !== 'error') setStatus('saved'); return }
      if (!firstUnsentAt) firstUnsentAt = Date.now()
      if (status === 'error') return // a retry is already scheduled
      const waited = Date.now() - firstUnsentAt
      schedule(Math.max(0, Math.min(idleMs, maxWaitMs - waited)))
    },
    flush: () => send(),
    reset(doc) {
      clearTimeout(timer)
      latest = doc
      savedKey = doc ? opts.key(doc) : null
      firstUnsentAt = 0
      failures = 0
      setStatus('saved')
    },
    dispose() { disposed = true; clearTimeout(timer) },
  }
}
