import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import '../../styles/signin.css'
import { useApp } from '../../state/app'
import { useFocusTrap } from '../../lib/useFocusTrap'
import { CODE_LENGTH, EMAIL_HAS_CODE, mailApp, useEmailSignIn } from '../../lib/useEmailSignIn'
import { noteAuthMethod, track } from '../../lib/analytics'
import { LogoMark } from '../Logo'
import { CodeInput } from './CodeInput'
import { Loader } from '../Loader'

// The one sign-in dialog, used on the marketing pages and inside the app.
// States: choose a method → (sending) → enter the code / open the link → (verifying) → signed in. Every step has its error state.

const GOOGLE_ON = import.meta.env.VITE_GOOGLE_AUTH !== 'false'
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/

const P = {
  x: 'M18 6 6 18M6 6l12 12',
  back: 'M19 12H5M12 19l-7-7 7-7',
  mail: 'M4 4h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM22 6l-10 7L2 6',
  check: 'M20 6 9 17l-5-5',
  ext: 'M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6M15 3h6v6M10 14 21 3',
  alert: 'M12 9v4m0 4h.01M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z',
}
const Ico = ({ d, s = 16, w = 2 }: { d: string; s?: number; w?: number }) => (
  <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>
)
const Spin = () => <Loader size="xs" tone="current" />
const GoogleG = () => (
  <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" /><path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" /><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" /><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" /></svg>
)

/** Which theme to draw in when the caller doesn't say: the app's own setting, then the system's. */
function resolvedTheme(): 'light' | 'dark' {
  const t = document.documentElement.getAttribute('data-theme')
  if (t === 'light' || t === 'dark') return t
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

export function SignInDialog({ open, onClose, onDone, theme, title = 'Sign in to ProductRez', reason, note }: {
  open: boolean
  onClose: () => void
  onDone: () => void
  theme?: 'light' | 'dark'
  title?: string
  /** Why we are asking, e.g. "Sign in to save your progress." Replaces the default subtitle. */
  reason?: string
  /** A line shown above the legal footer, e.g. that the resume check will be saved. */
  note?: string
}) {
  const { api, user } = useApp()
  const s = useEmailSignIn({ open, onSignedIn: onDone })
  const trap = useFocusTrap<HTMLDivElement>(open)
  const emailRef = useRef<HTMLInputElement>(null)
  const [touched, setTouched] = useState(false)
  const [google, setGoogle] = useState<'idle' | 'busy' | 'err'>('idle')
  const [gErr, setGErr] = useState('')
  const demo = s.demo
  const sending = s.busy === 'sending'
  const verifying = s.busy === 'verifying'
  const busy = sending || verifying || google === 'busy'

  // Focus the dialog, not the email field: the keyboard should only open once someone chooses email.
  useEffect(() => { if (open) { setTouched(false); setGoogle('idle'); setGErr(''); setTimeout(() => trap.current?.focus(), 0) } }, [open]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!open) return
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape' && !busy) onClose() }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [open, onClose, busy])
  // Signed in somewhere else (another tab) while this still asks for an email: carry on.
  useEffect(() => { if (open && user && !demo && s.step === 'email') onDone() }, [open, user, demo, s.step, onDone])
  if (!open || !api) return null

  const email = s.email.trim()
  const valid = EMAIL_RE.test(email)
  const showInvalid = touched && email.length > 0 && !valid
  const mail = mailApp(s.email)
  const th = theme ?? resolvedTheme()

  const startGoogle = () => {
    setGErr(''); s.setErr(''); setGoogle('busy')
    noteAuthMethod('google'); track('auth_method_chosen', { method: 'google' })
    api.signInWithGoogle().catch((e: Error) => {
      setGoogle('err')
      setGErr(/provider is not enabled|unsupported provider/i.test(e.message) ? 'Google sign-in isn’t available right now. Continue with email instead.' : 'We couldn’t reach Google. Try again, or continue with email.')
    })
  }
  const submitEmail = (e: React.FormEvent) => {
    e.preventDefault()
    setTouched(true)
    if (!valid || busy) return
    setGErr('')
    void s.send()
  }

  let body
  if (s.step === 'done') {
    body = (
      <div className="si-done" role="status" aria-live="polite">
        <span className="si-done-ico"><Ico d={P.check} s={28} w={3} /></span>
        <h2>You’re signed in</h2>
        {note && <p>{note}</p>}
      </div>
    )
  } else if (s.step === 'code') {
    const complete = s.code.length === CODE_LENGTH
    body = (
      <>
        <button type="button" className="si-back" onClick={s.back} disabled={verifying}><Ico d={P.back} s={15} />Back</button>
        <div className="si-head">
          <span className="si-badge"><Ico d={P.mail} s={22} /></span>
          <h2>Check your email</h2>
          <p>{EMAIL_HAS_CODE ? 'Enter the 6-digit code we sent to' : 'We sent a sign-in link to'}<b className="si-email">{s.email}</b>{!EMAIL_HAS_CODE && 'Open it on this device to continue.'}</p>
        </div>
        {EMAIL_HAS_CODE ? (
          <form className="si-form" onSubmit={(e) => { e.preventDefault(); if (complete) s.setCode(s.code) }}>
            <CodeInput value={s.code} onChange={s.setCode} disabled={verifying} invalid={!!s.err} shake={s.shake} autoFocus />
            {s.err && <p className="si-err" role="alert"><Ico d={P.alert} s={15} />{s.err}</p>}
            <button type="submit" className="si-btn primary" disabled={!complete || verifying}>
              {verifying ? <><Spin />Verifying…</> : 'Verify'}
            </button>
            {mail && <a className="si-btn quiet" href={mail.url} target="_blank" rel="noopener noreferrer">Open {mail.name}<Ico d={P.ext} s={14} /></a>}
          </form>
        ) : (
          <div className="si-form">
            <p className="si-wait" role="status"><Spin />Waiting for you to open the link…</p>
            {s.err && <p className="si-err" role="alert"><Ico d={P.alert} s={15} />{s.err}</p>}
            {mail && <a className="si-btn primary" href={mail.url} target="_blank" rel="noopener noreferrer">Open {mail.name}<Ico d={P.ext} s={14} /></a>}
          </div>
        )}
        <div className="si-help">
          <span>Didn’t get it? Check your spam folder, or{' '}
            {s.wait > 0
              ? <span className="si-muted">resend in 0:{String(s.wait).padStart(2, '0')}</span>
              : <button type="button" className="si-link" onClick={() => void s.send(true)} disabled={s.busy !== null}>{sending ? 'sending…' : `resend ${EMAIL_HAS_CODE ? 'code' : 'link'}`}</button>}.
          </span>
          <span>Wrong address? <button type="button" className="si-link" onClick={s.back} disabled={verifying}>Change email</button></span>
        </div>
      </>
    )
  } else {
    const err = gErr || s.err
    body = (
      <>
        <div className="si-head">
          <span className="si-logo"><LogoMark size={40} /></span>
          <h2>{title}</h2>
          {reason && <p>{reason}</p>}
        </div>
        {!demo && GOOGLE_ON && (
          <>
            <button type="button" className="si-btn google" onClick={startGoogle} disabled={busy}>
              {google === 'busy' ? <><Spin />Connecting to Google…</> : <><GoogleG />Continue with Google</>}
            </button>
            <div className="si-or"><span>or</span></div>
          </>
        )}
        <form className="si-form" onSubmit={submitEmail} noValidate>
          <label className="si-label" htmlFor="si-email">Email</label>
          <input
            id="si-email" ref={emailRef} type="email" className={'si-input' + (showInvalid ? ' bad' : '')}
            placeholder="name@example.com" autoComplete="email" inputMode="email" autoCapitalize="off" spellCheck={false}
            value={s.email} disabled={sending}
            onChange={(e) => { s.setEmail(e.target.value); if (s.err) s.setErr('') }}
            onBlur={() => setTouched(true)}
            aria-invalid={showInvalid || undefined} aria-describedby={showInvalid ? 'si-email-err' : undefined}
          />
          {showInvalid && <p className="si-field-err" id="si-email-err">Enter a valid email address, like name@example.com.</p>}
          {err && <p className="si-err" role="alert"><Ico d={P.alert} s={15} />{err}</p>}
          <button type="submit" className="si-btn primary" disabled={!valid || busy}>
            {sending ? <><Spin />{s.slow ? 'Still sending…' : 'Sending code…'}</> : 'Continue'}
          </button>
        </form>
        {note && <p className="si-note">{note}</p>}
        {demo && <p className="si-note">Demo mode: no email is sent and everything stays in this browser.</p>}
        <p className="si-legal">By continuing, you agree to our <a href="/terms" target="_blank" rel="noopener">Terms</a> and <a href="/privacy" target="_blank" rel="noopener">Privacy Policy</a>.</p>
      </>
    )
  }

  // Rendered at the top of the page so the styles of whatever opened it never leak in.
  return createPortal(
    <div className="si-overlay" data-theme={th} role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget && !busy) onClose() }}>
      <div className="si-card" ref={trap} tabIndex={-1} role="dialog" aria-modal="true" aria-label="Sign in">
        {s.step !== 'done' && <button type="button" className="si-close" onClick={onClose} disabled={busy} aria-label="Close"><Ico d={P.x} s={16} /></button>}
        {body}
      </div>
    </div>,
    document.body,
  )
}
