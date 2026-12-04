import { useEffect, useRef, useState } from 'react'
import { useApp } from '../../state/app'
import { LogoMark } from '../Logo'
import { GoogleG, Ico } from './icons'
import { analysisStore } from '../../lib/g/store'
import { useScanTimeline, type ScanStage } from '../../lib/g/scan'
import { AiLog } from './AiLog'
import { EMAIL_HAS_CODE, useEmailSignIn } from '../../lib/useEmailSignIn'
import { EmailCodeStep, SignInDone } from '../auth/EmailCodeStep'
import { noteAuthMethod, track } from '../../lib/analytics'

export function GToast({ msg }: { msg: string }) {
  return (
    <div className={'g-toast' + (msg ? ' g-show' : '')} role="status" aria-live="polite">
      <Ico n="info" sm />
      <span>{msg || 'Please upload your resume first.'}</span>
    </div>
  )
}

// Google is on in Supabase; set VITE_GOOGLE_AUTH=false on a host to hide the button.
const GOOGLE_ON = import.meta.env.VITE_GOOGLE_AUTH !== 'false'
const friendly = (m: string | undefined, fallback: string) => (/provider is not enabled|unsupported provider/i.test(m ?? '') ? 'Google sign-in is not available yet. Use your email instead.' : !m || /fetch|network|load failed|timeout/i.test(m) ? 'We could not reach the sign-in service. Please try again in a moment.' : m || fallback)

export function GScan({ open, plan, sub }: { open: boolean; plan: ScanStage[] | null; sub: string }) {
  const v = useScanTimeline(open, plan)
  const titles = plan?.map((p) => p.title) ?? []
  return (
    <div className={'scan-overlay' + (open ? ' g-open' : '')} role="dialog" aria-modal="true" aria-label="Analyzing your resume" aria-hidden={!open}>
      <div className="scan-modal">
        <div className="g-scan-doc">
          <div className="scan-laser" />
          <div className="sd-h" /><div className="sd-l" /><div className="sd-l g-s" /><div className="sd-l" /><div className="sd-l g-s" /><div className="sd-l" />
        </div>
        <h3>{v.stage >= 0 && titles[v.stage] ? titles[v.stage] + '…' : 'Analyzing your PM resume'}</h3>
        <p className="scan-sub">{sub}</p>
        <div className="scan-progress"><div className="scan-bar" style={{ width: `${v.pct}%`, transition: 'width 0.3s linear' }} /></div>
        <div className="ai-meta"><span>Step {Math.max(1, v.stage + 1)} of {titles.length || 6}</span><span>{v.pct}%</span></div>
        <div className="scan-steps">
          {titles.map((s, i) => (
            <div key={s} className={'scan-step' + (v.stage === i ? ' g-active' : v.stage > i ? ' g-done' : '')}>
              <span className="step-dot">{v.stage > i && <svg style={{ width: 10, height: 10, stroke: '#fff', fill: 'none', strokeWidth: 3, strokeLinecap: 'round', strokeLinejoin: 'round' }} viewBox="0 0 24 24"><polyline points="20 6 9 17 4 12" /></svg>}</span>
              <span>{s}</span>
            </div>
          ))}
        </div>
        <AiLog view={v} />
      </div>
    </div>
  )
}

/** Sign-in dialog in the marketing design. Uses the real auth API: an emailed 6-digit code (the email also has a button), and Google. */
export function GAuth({ open, title, onClose, onDone }: { open: boolean; title: string; onClose: () => void; onDone: () => void }) {
  const { api, user } = useApp()
  const s = useEmailSignIn({ open, onSignedIn: onDone })
  const first = useRef<HTMLInputElement>(null)
  const [gErr, setGErr] = useState('')
  const demo = s.demo

  useEffect(() => { if (open) { setGErr(''); setTimeout(() => first.current?.focus(), 60) } }, [open])
  useEffect(() => {
    if (!open) return
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [open, onClose])
  // Signed in elsewhere while the sheet still asks for an email: carry on as if they had signed in here.
  useEffect(() => { if (open && user && s.step === 'email') onDone() }, [open, user, s.step, onDone])
  if (!open) return null

  const sending = s.busy === 'sending'
  const err = s.err || gErr
  return (
    <div className="auth-overlay g-open" role="dialog" aria-modal="true" aria-label="Sign in" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="auth-card">
        <button type="button" className="auth-close" onClick={onClose} aria-label="Close"><Ico n="x" sm /></button>
        {s.step === 'done' ? <SignInDone note={analysisStore.get() ? 'Your resume check is saved to your account.' : undefined} /> : (
          <>
            <div className="auth-head">
              <div className="auth-mark"><LogoMark size={38} /></div>
              <h3>{s.step === 'email' ? title : (EMAIL_HAS_CODE ? 'Enter your code' : 'Check your email')}</h3>
              {s.step === 'code' && <p>We sent a {EMAIL_HAS_CODE ? '6-digit code' : 'sign-in link'} to <b>{s.email}</b>. It arrives in a few seconds.</p>}
            </div>
            {s.step === 'email' ? (
              <form onSubmit={(e) => { e.preventDefault(); setGErr(''); void s.send() }}>
                {!demo && GOOGLE_ON && (
                  <>
                    <button type="button" className="google-btn" onClick={() => { noteAuthMethod('google'); track('auth_method_chosen', { method: 'google' }); api?.signInWithGoogle().catch((e) => setGErr(friendly(e.message, 'Google sign-in is not available right now.'))) }}><GoogleG /> Continue with Google</button>
                    <div className="auth-div">or continue with email</div>
                  </>
                )}
                <input ref={first} type="email" className="auth-input" placeholder="you@company.com" aria-label="Email" autoComplete="email" inputMode="email" value={s.email} onChange={(e) => s.setEmail(e.target.value)} />
                {err && <p className="drop-err" role="alert" style={{ marginTop: 0, marginBottom: 10 }}>{err}</p>}
                <button type="submit" className="g-btn btn-primary btn-main" style={{ width: '100%', padding: 11 }} disabled={sending}>
                  {sending ? <><span className="auth-spin" />{s.slow ? 'Still sending…' : 'Sending your code…'}</> : demo ? 'Continue' : 'Email me a code'}
                </button>
                {demo && <div className="auth-foot">Demo mode: no email is sent and everything stays in this browser.</div>}
              </form>
            ) : <EmailCodeStep s={s} />}
            {s.step === 'email' && analysisStore.get() && <div className="auth-foot" style={{ marginTop: 0, marginBottom: 8 }}>Your resume check will be saved to your account, replacing any earlier one.</div>}
            {s.step === 'email' && <div className="auth-foot">By continuing, you agree to our <a href="/terms" style={{ color: 'inherit' }}>Terms</a> and <a href="/privacy" style={{ color: 'inherit' }}>Privacy Policy</a>.</div>}
          </>
        )}
      </div>
    </div>
  )
}
