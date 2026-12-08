// Opens Dodo's checkout as an overlay on our page, so the customer never leaves ProductRez. If the overlay can't load
// (script blocked, old browser, network), it falls back to Dodo's hosted page, which sends the customer back to
// /pricing?checkout=return with the payment id. Either way the server confirms the payment with Dodo before unlocking:
// overlay events are only hints (Dodo's own docs say not to rely on them), so while the overlay is open we also ask the
// server every few seconds, and the server asks Dodo.

import type { CheckoutStatus } from './types'

export type CheckoutOutcome =
  /** Dodo handed back its return URL (card payments usually do this). */
  | { kind: 'returned'; paymentId: string | null; status: string | null }
  /** The server saw the payment succeed while the overlay was open. */
  | { kind: 'paid' }
  /** The overlay closed. `attempted` = the customer pressed Pay (or a payment status came back), so a charge may exist. */
  | { kind: 'closed'; attempted: boolean }
  | { kind: 'navigated' }

/** Reads payment_id and status from the return URL Dodo hands back. */
export function parseReturn(url: string): { paymentId: string | null; status: string | null } {
  try {
    const u = new URL(url, typeof window === 'undefined' ? 'https://productrez.com' : window.location.origin)
    return { paymentId: u.searchParams.get('payment_id'), status: u.searchParams.get('status') }
  } catch {
    return { paymentId: null, status: null }
  }
}

let sdkPromise: Promise<typeof import('dodopayments-checkout')> | null = null
const loadSdk = () => (sdkPromise ??= import('dodopayments-checkout').catch((e) => { sdkPromise = null; throw e }))

/**
 * Called when the pricing page opens: fetches the checkout script and opens the connection to Dodo's checkout ahead of
 * time, so a click only waits for the checkout session itself.
 */
export function preloadCheckout(testMode: boolean) {
  void loadSdk().catch(() => { /* the click will fall back to the hosted page */ })
  const origin = testMode ? 'https://test.checkout.dodopayments.com' : 'https://checkout.dodopayments.com'
  if (typeof document === 'undefined' || document.querySelector(`link[rel=preconnect][href="${origin}"]`)) return
  for (const rel of ['preconnect', 'dns-prefetch']) {
    const l = document.createElement('link')
    l.rel = rel; l.href = origin; l.crossOrigin = 'anonymous'
    document.head.appendChild(l)
  }
}

let onShown: ((mode: 'overlay' | 'hosted') => void) | undefined

/**
 * Adds a history entry for the open checkout and calls `onBack` when the browser's back button pops it. `release` removes
 * the entry when the checkout closed some other way (X, payment done), and resolves once the browser has gone back, so the
 * page can navigate afterwards without that pending "back" undoing it.
 */
export type BackHandle = { onBack?: () => void; popped: boolean; forget(): void; release(): Promise<void> }
export function backCloses(onBack?: () => void): BackHandle {
  const KEY = 'prCheckout'
  let live = true
  const h: BackHandle = {
    onBack,
    popped: false,
    forget() { if (live) { live = false; window.removeEventListener('popstate', onPop) } },
    release(): Promise<void> {
      if (!live) return Promise.resolve()
      live = false
      window.removeEventListener('popstate', onPop)
      if (!(window.history.state as Record<string, unknown> | null)?.[KEY]) return Promise.resolve()
      return new Promise<void>((res) => {
        const t = window.setTimeout(fin, 600)
        function fin() { clearTimeout(t); window.removeEventListener('popstate', fin); res() }
        window.addEventListener('popstate', fin)
        window.history.back()
      })
    },
  }
  function onPop() { if (!live) return; live = false; window.removeEventListener('popstate', onPop); h.popped = true; h.onBack?.() }
  try {
    window.history.pushState({ ...(window.history.state ?? {}), [KEY]: true }, '')
    window.addEventListener('popstate', onPop)
  } catch { live = false }
  return h
}
function goHosted(url: string): CheckoutOutcome {
  onShown?.('hosted')
  window.location.assign(url)
  return { kind: 'navigated' }
}

export async function openCheckout(url: string, testMode: boolean, status?: () => Promise<CheckoutStatus>, shown?: (mode: 'overlay' | 'hosted') => void, given?: BackHandle, settling?: (o: CheckoutOutcome) => void): Promise<CheckoutOutcome> {
  // Made at the tap itself when possible: Android skips history entries a page adds without a recent tap.
  const back = given ?? backCloses()
  if (back.popped) return { kind: 'closed', attempted: false }
  let told = false
  onShown = (m) => { if (!told) { told = true; shown?.(m) } }
  let sdk: typeof import('dodopayments-checkout')
  try {
    sdk = await loadSdk()
  } catch {
    back.forget()
    return goHosted(url)
  }
  const { DodoPayments } = sdk
  if (back.popped) return { kind: 'closed', attempted: false }

  return new Promise<CheckoutOutcome>((resolve) => {
    let settled = false
    let opened = false
    let attempted = false
    let poll = 0
    // The phone's back button closes the checkout like its X does: opening it adds one history entry, back pops it.
    back.onBack = () => { close(); done({ kind: 'closed', attempted }) }
    const done = (o: CheckoutOutcome) => {
      if (settled) return
      settled = true; clearTimeout(timer); clearInterval(poll)
      // leaving for the hosted page: going back now would cancel that navigation
      if (o.kind === 'navigated') { back.forget(); resolve(o); return }
      settling?.(o) // e.g. show "confirming" right away instead of after the history step is undone
      void back.release().then(() => resolve(o))
    }
    const close = () => { try { if (DodoPayments.Checkout.isOpen()) DodoPayments.Checkout.close() } catch { /* already gone */ } }

    // the overlay should report itself within a few seconds; if it doesn't, use the hosted page instead
    const timer = window.setTimeout(() => { if (!opened) { close(); done(goHosted(url)) } }, 15000)

    try {
      DodoPayments.Initialize({
        mode: testMode ? 'test' : 'live',
        displayType: 'overlay',
        onEvent: (e) => {
          const data = (e.data ?? {}) as { message?: { redirect_to?: string }; redirect_to?: string }
          switch (e.event_type) {
            case 'checkout.opened':
            case 'checkout.form_ready':
              opened = true
              onShown?.('overlay')
              break
            case 'checkout.pay_button_clicked':
            case 'checkout.status':
              attempted = true
              break
            case 'checkout.redirect_requested': {
              // payment finished (or failed) inside the overlay: we stay on our page and confirm it ourselves
              const to = data.message?.redirect_to ?? data.redirect_to ?? ''
              const r = parseReturn(to)
              close()
              if (r.paymentId) done({ kind: 'returned', ...r })
              else if (to) done(goHosted(to))
              else done({ kind: 'closed', attempted: true })
              break
            }
            case 'checkout.link_expired':
              close()
              done({ kind: 'closed', attempted })
              break
            case 'checkout.error':
              if (!opened) { close(); done(goHosted(url)) }
              break
            case 'checkout.closed':
              done({ kind: 'closed', attempted })
              break
          }
        },
      })
      DodoPayments.Checkout.open({ checkoutUrl: url, options: { manualRedirect: true, showTimer: false } })
      if (status) {
        let busy = false
        poll = window.setInterval(async () => {
          if (busy || settled) return
          busy = true
          try {
            const s = await status()
            if (s === 'paid') { close(); done({ kind: 'paid' }) }
            else if (s === 'pending') attempted = true
          } catch { /* keep waiting */ } finally { busy = false }
        }, 2500)
      }
    } catch {
      done(goHosted(url))
    }
  })
}
