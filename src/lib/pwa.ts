import { registerSW } from 'virtual:pwa-register'
import { track } from './analytics'

/**
 * A new build is downloaded in the background. Before the person has tapped or typed anything (for example someone returning after a
 * release, whose browser still holds the old version), it is swapped in straight away, so they never see an update prompt.
 * Once they have started using the page it is never forced: a reload would throw away work in progress, such as a resume check that is
 * not saved yet. Then the banner offers it, or it takes effect the next time all tabs are closed.
 */
type Listener = (ready: boolean) => void
let ready = false
let apply: (() => void) | null = null
let interacted = false
const listeners = new Set<Listener>()
const set = (v: boolean) => { ready = v; listeners.forEach((l) => l(v)) }

export function startPwa() {
  const mark = () => { interacted = true }
  for (const ev of ['pointerdown', 'keydown'] as const) window.addEventListener(ev, mark, { capture: true, once: true, passive: true })
  const update = registerSW({
    immediate: true,
    onNeedRefresh() {
      if (!interacted) { track('app_update_applied', { auto: true }); void update(true); return }
      set(true)
    },
  })
  apply = () => { void update(true) }
}
export const updateReady = () => ready
export const applyUpdate = () => { track('app_update_applied', { auto: false }); apply?.() }
export const dismissUpdate = () => set(false)
export function onUpdate(l: Listener) { listeners.add(l); return () => { listeners.delete(l) } }
