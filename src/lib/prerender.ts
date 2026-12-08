// Some public pages are prerendered at build time as the real page (scripts/prerender.ts writes them into #pr-pre, outside
// the app's #root), so a visitor sees the page at once instead of waiting for the app to load. The copy stays until the app
// has drawn a page of its own, then goes in the same frame, so the switch can't be seen.

/** Removes the prerendered copy, if there is one. Call from a layout effect of the page that replaces it. */
export function prerenderDone(): void {
  if (typeof document !== 'undefined') document.getElementById('pr-pre')?.remove()
}

/** True while the prerendered copy is on screen: a page that replaces it should keep the visitor's scroll position. */
export function prerenderShowing(): boolean {
  return typeof document !== 'undefined' && !!document.getElementById('pr-pre')
}
