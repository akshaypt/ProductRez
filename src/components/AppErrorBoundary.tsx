import { Component, type ReactNode } from 'react'
import { prerenderDone } from '../lib/prerender'

const KEY = 'pr.reloaded'

/** After a deploy, an open tab can ask for a page file that no longer exists. Reload once to fetch the new version. */
export function reloadOnce(): boolean {
  try {
    const at = Number(sessionStorage.getItem(KEY) || 0)
    if (Date.now() - at < 60_000) return false
    sessionStorage.setItem(KEY, String(Date.now()))
  } catch { /* storage blocked: still reload once */ }
  location.reload()
  return true
}

const isChunkError = (e: unknown) =>
  /dynamically imported module|Importing a module script failed|Failed to fetch|Loading chunk|ChunkLoadError|MIME type/i.test(String((e as Error)?.message ?? e))

export class AppErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  componentDidCatch(e: unknown) { prerenderDone(); if (isChunkError(e)) reloadOnce() }
  render() {
    if (!this.state.failed) return this.props.children
    return (
      <div role="alert" style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', padding: 24, background: 'var(--bg, #0b0b0f)', color: 'var(--text, #eee)', fontFamily: 'inherit', textAlign: 'center' }}>
        <div>
          <p style={{ margin: '0 0 16px' }}>Something went wrong loading this page.</p>
          <button className="btn primary" onClick={() => location.reload()}>Reload</button>
        </div>
      </div>
    )
  }
}
