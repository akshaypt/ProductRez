import { CodeInput } from './CodeInput'
import { Icon } from '../Icon'
import { EMAIL_HAS_CODE, mailApp, type useEmailSignIn } from '../../lib/useEmailSignIn'
import { Loader } from '../Loader'

type S = ReturnType<typeof useEmailSignIn>

/** Second step of email sign-in: the six digit code, checked as soon as it is complete, with the help people need if the email is slow. */
export function EmailCodeStep({ s }: { s: S }) {
  const mail = mailApp(s.email)
  const sending = s.busy === 'sending'
  return (
    <div>
      {EMAIL_HAS_CODE && <CodeInput value={s.code} onChange={s.setCode} disabled={s.busy === 'verifying'} invalid={!!s.err} shake={s.shake} autoFocus />}
      <p className={`auth-status ${s.err ? 'err' : ''}`} role={s.err ? 'alert' : 'status'} aria-live="polite">
        {s.busy === 'verifying' ? <><Loader size="xs" tone="current" className="ld-gap" />Checking your code…</> : s.err || (EMAIL_HAS_CODE ? '' : <><Loader size="xs" tone="current" className="ld-gap" />Waiting for you to tap the link…</>)}
      </p>
      <div className="auth-links">
        {mail && <a href={mail.url} target="_blank" rel="noopener noreferrer">Open {mail.name}</a>}
        <button type="button" disabled={s.busy !== null || s.wait > 0} onClick={() => void s.send(true)}>
          {sending ? 'Sending a new code…' : s.wait > 0 ? `Send a new ${EMAIL_HAS_CODE ? 'code' : 'link'} in ${s.wait}s` : EMAIL_HAS_CODE ? 'Send a new code' : 'Send a new link'}
        </button>
        <button type="button" onClick={s.back}>Use a different email</button>
      </div>
      <p className="auth-status" style={{ fontSize: '0.82rem', opacity: 0.65, marginTop: 10 }}>Can’t see it? Check spam. {EMAIL_HAS_CODE ? 'The email also has a button that signs you in.' : 'Open the link on this device and this screen updates on its own.'}</p>
    </div>
  )
}

/** Shown for a moment once signed in, so the sheet never closes without saying why. */
export function SignInDone({ note }: { note?: string }) {
  return (
    <div className="auth-done" role="status" aria-live="polite">
      <span className="ok"><Icon name="check" size={30} strokeWidth={3} /></span>
      <b>You’re signed in</b>
      {note && <span style={{ opacity: 0.75, fontSize: '0.9rem' }}>{note}</span>}
    </div>
  )
}
