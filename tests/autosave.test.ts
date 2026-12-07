import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createSaver } from '../src/lib/autosave'

type Doc = { text: string }
const setup = (save = vi.fn(async (_: Doc) => {})) => {
  const statuses: string[] = []
  const s = createSaver<Doc>({ save, key: (d) => d.text, onStatus: (x) => statuses.push(x) })
  return { s, save, statuses }
}
const flushMicro = async () => { for (let i = 0; i < 5; i++) await Promise.resolve() }

describe('autosave', () => {
  beforeEach(() => { vi.useFakeTimers() })
  afterEach(() => { vi.useRealTimers() })

  it('typing a sentence sends once, after the pause', async () => {
    const { s, save } = setup()
    s.reset({ text: '' })
    let t = ''
    for (const ch of 'Shipped checkout v2, lifting conversion 12%') { t += ch; s.change({ text: t }); vi.advanceTimersByTime(180) }
    expect(save).not.toHaveBeenCalled()
    vi.advanceTimersByTime(2500); await flushMicro()
    expect(save).toHaveBeenCalledTimes(1)
    expect(save.mock.calls[0][0].text).toBe(t)
  })

  it('long non-stop typing still saves at least every 20 seconds', async () => {
    const { s, save } = setup()
    s.reset({ text: '' })
    let t = ''
    for (let i = 0; i < 300; i++) { t += 'a'; s.change({ text: t }); vi.advanceTimersByTime(200); await flushMicro() } // 60s of typing
    expect(save.mock.calls.length).toBeGreaterThanOrEqual(2)
    expect(save.mock.calls.length).toBeLessThanOrEqual(3)
  })

  it('a change back to the saved content sends nothing', async () => {
    const { s, save, statuses } = setup()
    s.reset({ text: 'Hello' })
    s.change({ text: 'Hello!' }); s.change({ text: 'Hello' })
    vi.advanceTimersByTime(5000); await flushMicro()
    expect(save).not.toHaveBeenCalled()
    expect(statuses).not.toContain('saving')
  })

  it('flush sends at once, and only what is unsent', async () => {
    const { s, save } = setup()
    s.reset({ text: 'a' })
    s.change({ text: 'ab' })
    await s.flush()
    expect(save).toHaveBeenCalledTimes(1)
    await s.flush()
    expect(save).toHaveBeenCalledTimes(1)
  })

  it('one request at a time; edits made during it go in the next', async () => {
    let release!: () => void
    const save = vi.fn((_: Doc) => new Promise<void>((r) => { release = r }))
    const { s } = setup(save)
    s.reset({ text: '' })
    s.change({ text: 'a' }); vi.advanceTimersByTime(2500); await flushMicro()
    expect(save).toHaveBeenCalledTimes(1)
    s.change({ text: 'ab' }); vi.advanceTimersByTime(2500); await flushMicro()
    expect(save).toHaveBeenCalledTimes(1) // still waiting on the first
    release(); await flushMicro(); vi.advanceTimersByTime(2500); await flushMicro()
    expect(save).toHaveBeenCalledTimes(2)
    expect(save.mock.calls[1][0].text).toBe('ab')
  })

  it('a failed save reports the error and retries', async () => {
    let fail = true
    const save = vi.fn(async (_: Doc) => { if (fail) throw new Error('offline') })
    const { s, statuses } = setup(save)
    s.reset({ text: '' })
    s.change({ text: 'a' }); vi.advanceTimersByTime(2500); await flushMicro()
    expect(statuses.at(-1)).toBe('error')
    fail = false
    vi.advanceTimersByTime(5000); await flushMicro()
    expect(save).toHaveBeenCalledTimes(2)
    expect(statuses.at(-1)).toBe('saved')
  })
})
