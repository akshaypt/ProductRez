// Opens Dodo's checkout as an overlay on our page, so the customer never leaves ProductRez. If the overlay can't load
// (script blocked, old browser, network), it falls back to Dodo's hosted page, which sends the customer back to
// /pricing?checkout=return with the payment id. Either way the server confirms the payment with Dodo before unlocking.

export type CheckoutOutcome =
  | { kind: 'returned'; paymentId: string | null; status: string | null }
  | { kind: 'closed' }
  /** Our server recorded the payment as paid while the overlay was still open (some methods, like UPI QR, never send the overlay's redirect). */
  | { kind: 'paid' }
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

function goHosted(url: string): CheckoutOutcome {
  window.location.assign(url)
  return { kind: 'navigated' }
}

/**
 * `status` is polled while the overlay is open: as soon as the webhook has recorded the payment as paid we close the
 * overlay ourselves instead of waiting for an event that a payment method may never send.
 */
export async function openCheckout(url: string, testMode: boolean, status?: () => Promise<string | null>): Promise<CheckoutOutcome> {
  let sdk: typeof import('dodopayments-checkout')
  try {
    sdk = await import('dodopayments-checkout')
  } catch {
    return goHosted(url)
  }
  const { DodoPayments } = sdk

  return new Promise<CheckoutOutcome>((resolve) => {
    let settled = false
    let opened = false
    let poll = 0
    const done = (o: CheckoutOutcome) => { if (!settled) { settled = true; clearTimeout(timer); clearInterval(poll); resolve(o) } }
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
              break
            case 'checkout.redirect_requested': {
              // payment finished (or failed) inside the overlay: we stay on our page and confirm it ourselves
              const to = data.message?.redirect_to ?? data.redirect_to ?? ''
              const r = parseReturn(to)
              close()
              if (r.paymentId) done({ kind: 'returned', ...r })
              else if (to) done(goHosted(to))
              else done({ kind: 'closed' })
              break
            }
            case 'checkout.link_expired':
              close()
              done({ kind: 'closed' })
              break
            case 'checkout.error':
              if (!opened) { close(); done(goHosted(url)) }
              break
            case 'checkout.closed':
              done({ kind: 'closed' })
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
            if ((await status()) === 'paid') { close(); done({ kind: 'paid' }) }
          } catch { /* keep waiting */ } finally { busy = false }
        }, 3000)
      }
    } catch {
      done(goHosted(url))
    }
  })
}
