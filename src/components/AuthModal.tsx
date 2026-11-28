import { useEffect, useRef, useState } from 'react'
import { useApp } from '../state/app'
import { useFocusTrap } from '../lib/useFocusTrap'
import { Icon } from './Icon'
import { LogoMark } from './Logo'

const GOOGLE_ON = import.meta.env.VITE_GOOGLE_AUTH === 'true'

export function AuthModal() {
  const { authOpen, closeAuth, api, authReason, toast, user } = useApp()
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [step, setStep] = useState<'email' | 'code'>('email')
  const [wait, setWait] = useState(0)
  useEffect(() => { if (wait <= 0) return; const id = setTimeout(() => setWait((w) => w - 1), 1000); return () => clearTimeout(id) }, [wait])
  const [busy, setBusy] = useState(false)
  const first = useRef<HTMLInputElement>(null)
  const trap = useFocusTrap<HTMLDivElement>(authOpen)
  const demo = api?.mode === 'demo'

  useEffect(() => {
    if (authOpen) {
      setStep('email')
      setCode('')
      setTimeout(() => first.current?.focus(), 50)
    }
  }, [authOpen])
  // The email may carry a magic link instead of a code: when it is clicked (in this or another tab) the session
  // arrives through the auth listener, so close the dialog on our own.
  useEffect(() => {
    if (authOpen && user && !demo) {
      closeAuth()
      toast('Signed in')
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, authOpen])
  useEffect(() => {
    if (!authOpen) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && closeAuth()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [authOpen, closeAuth])
  if (!authOpen || !api) return null

  const submitEmail = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!/^\S+@\S+\.\S+$/.test(email)) return toast('Enter a valid email address', 'err')
    setBusy(true)
    try {
      if (demo) {
        await api.verifyCode(email, '000000')
        toast('Signed in (demo mode)')
        closeAuth()
      } else {
        await api.sendCode(email)
        setWait(30)
        setStep('code')
      }
    } catch (err) {
      toast((err as Error).message || 'Could not send the code', 'err')
    } finally {
      setBusy(false)
    }
  }
  const submitCode = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true)
    try {
      await api.verifyCode(email, code.trim())
      closeAuth()
      toast('Welcome to ProductRez')
    } catch (err) {
      toast((err as Error).message || 'That code did not work', 'err')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="overlay" role="dialog" aria-modal="true" aria-label="Sign in" onMouseDown={(e) => e.target === e.currentTarget && closeAuth()}>
      <div className="card modal" ref={trap}>
        <button className="x" onClick={closeAuth} aria-label="Close">
          <Icon name="x" size={16} />
        </button>
        <div className="stack">
          <LogoMark size={44} />
          <div>
            <h2 style={{ fontSize: '1.8rem' }}>{step === 'email' ? 'Sign in to ship your career' : 'Check your inbox'}</h2>
            <p className="muted" style={{ marginTop: 6 }}>
              {authReason || (step === 'email' ? 'No password. We’ll email you a secure sign-in link.' : `We sent a sign-in email to ${email}.`)}
            </p>
          </div>
          {step === 'email' ? (
            <form className="stack" onSubmit={submitEmail}>
              <div className="field">
                <label htmlFor="em">Email</label>
                <input id="em" ref={first} className="input" type="email" autoComplete="email" inputMode="email" placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} />
              </div>
              <button className="btn lg block" disabled={busy}>
                {busy ? 'One sec…' : demo ? 'Continue' : 'Email me a sign-in link'} <Icon name="arrow" size={18} />
              </button>
              {!demo && GOOGLE_ON && (
                <button type="button" className="btn ghost block" onClick={() => api.signInWithGoogle().catch((e) => toast(/provider is not enabled|unsupported provider/i.test(e.message) ? 'Google sign-in is not available yet. Use your email instead.' : e.message, 'err'))}>
                  Continue with Google
                </button>
              )}
              {demo && <p className="faint" style={{ fontSize: '0.85rem' }}>Demo mode: no email is sent and everything stays in this browser.</p>}
            </form>
          ) : (
            <div className="stack">
              <p className="muted" style={{ fontSize: '0.95rem' }}>
                Open the email and <b>click the sign-in link</b> on this device. This window closes by itself once you’re in.
              </p>
              <button type="button" className="btn lg block" style={{ opacity: busy || wait > 0 ? 0.5 : 1, cursor: busy || wait > 0 ? 'not-allowed' : 'pointer' }} disabled={busy || wait > 0} onClick={async () => {
                setBusy(true)
                try { await api.sendCode(email); setWait(30); toast('Sent again. Check your inbox and spam.') } catch (err) { toast((err as Error).message || 'Could not send the email', 'err') } finally { setBusy(false) }
              }}>
                {busy ? 'Sending…' : wait > 0 ? `Send again in ${wait}s` : 'Send the link again'}
              </button>
              <details>
                <summary className="muted" style={{ cursor: 'pointer', fontSize: '0.9rem' }}>Email shows a code instead?</summary>
                <form className="stack" onSubmit={submitCode} style={{ marginTop: 10 }}>
                  <input className="input otp" inputMode="numeric" autoComplete="one-time-code" maxLength={8} placeholder="••••••" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} aria-label="One-time code" />
                  <button className="btn block" disabled={busy || code.length < 6}>{busy ? 'Verifying…' : 'Verify code'}</button>
                </form>
              </details>
              <button type="button" className="link-btn" onClick={() => setStep('email')}>
                Use a different email
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
