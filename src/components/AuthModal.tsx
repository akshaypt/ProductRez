import { useEffect, useRef } from 'react'
import { useApp } from '../state/app'
import { useFocusTrap } from '../lib/useFocusTrap'
import { Icon } from './Icon'
import { LogoMark } from './Logo'
import { EMAIL_HAS_CODE, useEmailSignIn } from '../lib/useEmailSignIn'
import { EmailCodeStep, SignInDone } from './auth/EmailCodeStep'
import { noteAuthMethod, track } from '../lib/analytics'

// Google is on in Supabase; set VITE_GOOGLE_AUTH=false on a host to hide the button.
const GOOGLE_ON = import.meta.env.VITE_GOOGLE_AUTH !== 'false'

export function AuthModal() {
  const { authOpen, closeAuth, api, authReason, toast, user } = useApp()
  const s = useEmailSignIn({ open: authOpen, onSignedIn: () => { closeAuth(); toast('Signed in') } })
  const first = useRef<HTMLInputElement>(null)
  const trap = useFocusTrap<HTMLDivElement>(authOpen)
  const demo = s.demo

  useEffect(() => { if (authOpen) setTimeout(() => first.current?.focus(), 50) }, [authOpen])
  // Signed in somewhere else while the sheet was still asking for the email: close on our own.
  useEffect(() => {
    if (authOpen && user && !demo && s.step === 'email') { closeAuth(); toast('Signed in') }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, authOpen])
  useEffect(() => {
    if (!authOpen) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && closeAuth()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [authOpen, closeAuth])
  if (!authOpen || !api) return null

  const sending = s.busy === 'sending'
  return (
    <div className="overlay" role="dialog" aria-modal="true" aria-label="Sign in" onMouseDown={(e) => e.target === e.currentTarget && closeAuth()}>
      <div className="card modal" ref={trap}>
        <button className="x" onClick={closeAuth} aria-label="Close">
          <Icon name="x" size={16} />
        </button>
        <div className="stack">
          {s.step === 'done' ? <SignInDone /> : (
            <>
              <LogoMark size={44} />
              <div>
                <h2 style={{ fontSize: '1.8rem' }}>{s.step === 'email' ? 'Sign in to ship your career' : (EMAIL_HAS_CODE ? 'Enter your code' : 'Check your email')}</h2>
                <p className="muted" style={{ marginTop: 6 }}>
                  {s.step === 'email'
                    ? authReason || 'No password. We’ll email you a sign-in ' + (EMAIL_HAS_CODE ? 'code.' : 'link.')
                    : <>We sent a {EMAIL_HAS_CODE ? '6-digit code' : 'sign-in link'} to <b>{s.email}</b>. It arrives in a few seconds.</>}
                </p>
              </div>
              {s.step === 'email' ? (
                <form className="stack" onSubmit={(e) => { e.preventDefault(); void s.send() }}>
                  <div className="field">
                    <label htmlFor="em">Email</label>
                    <input id="em" ref={first} className="input" type="email" autoComplete="email" inputMode="email" placeholder="you@example.com" value={s.email} onChange={(e) => s.setEmail(e.target.value)} aria-invalid={!!s.err || undefined} />
                  </div>
                  {s.err && <p className="auth-status err" role="alert" style={{ margin: 0, textAlign: 'left' }}>{s.err}</p>}
                  <button className="btn lg block" disabled={sending}>
                    {sending ? <><span className="auth-spin" />{s.slow ? 'Still sending…' : 'Sending your code…'}</> : <>{demo ? 'Continue' : 'Email me a code'} <Icon name="arrow" size={18} /></>}
                  </button>
                  {!demo && GOOGLE_ON && (
                    <button type="button" className="btn ghost block" onClick={() => { noteAuthMethod('google'); track('auth_method_chosen', { method: 'google' }); return api.signInWithGoogle().catch((e) => toast(/provider is not enabled|unsupported provider/i.test(e.message) ? 'Google sign-in is not available yet. Use your email instead.' : e.message, 'err')) }}>
                      Continue with Google
                    </button>
                  )}
                  {demo && <p className="faint" style={{ fontSize: '0.85rem' }}>Demo mode: no email is sent and everything stays in this browser.</p>}
                </form>
              ) : <EmailCodeStep s={s} />}
            </>
          )}
        </div>
      </div>
    </div>
  )
}
