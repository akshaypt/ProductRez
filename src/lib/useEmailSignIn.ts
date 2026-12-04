import { useCallback, useEffect, useRef, useState } from 'react'
import { useApp } from '../state/app'
import { noteAuthMethod, track } from './analytics'

export type SignInStep = 'email' | 'code' | 'done'
export const CODE_LENGTH = 6
/** True once the Supabase email template carries {{ .Token }} (needs custom SMTP). Until then the email is link-only, so the screen must not ask for a code. Set VITE_EMAIL_CODE=1 with the template. */
export const EMAIL_HAS_CODE = import.meta.env.VITE_EMAIL_CODE === '1'
const SEND_TIMEOUT_MS = 20000

/** Mail apps we can send people straight to once the code is on its way. */
export function mailApp(email: string): { name: string; url: string } | null {
  const d = email.split('@')[1]?.toLowerCase() ?? ''
  if (/^(gmail|googlemail)\.com$/.test(d)) return { name: 'Gmail', url: 'https://mail.google.com/mail/u/0/#search/from%3Aproductrez+newer_than%3A1d' }
  if (/^(outlook|hotmail|live|msn)\./.test(d)) return { name: 'Outlook', url: 'https://outlook.live.com/mail/' }
  if (/^yahoo\./.test(d) || d === 'ymail.com') return { name: 'Yahoo Mail', url: 'https://mail.yahoo.com/' }
  if (/^(icloud|me|mac)\.com$/.test(d)) return { name: 'iCloud Mail', url: 'https://www.icloud.com/mail' }
  if (/^(proton\.me|protonmail\.com|pm\.me)$/.test(d)) return { name: 'Proton Mail', url: 'https://mail.proton.me/' }
  return null
}

const withTimeout = <T,>(p: Promise<T>, ms: number): Promise<T> =>
  new Promise((resolve, reject) => {
    const id = setTimeout(() => reject(new Error('timeout')), ms)
    p.then((v) => { clearTimeout(id); resolve(v) }, (e) => { clearTimeout(id); reject(e) })
  })

/** Words for the person, never the raw error from the auth service. */
export function signInMessage(raw: string | undefined, kind: 'send' | 'verify'): string {
  const m = raw ?? ''
  if (m === 'timeout') return 'This is taking longer than usual. Check your connection and try again.'
  if (/email rate limit|too many/i.test(m)) return 'We have sent a lot of sign-in emails in the last hour. Please try again a little later, or continue with Google.'
  if (/after \d+ seconds|rate limit/i.test(m)) return 'We just sent you an email. Give it a moment, then ask for a new one.'
  if (kind === 'verify') return /expired|invalid/i.test(m) || !m ? 'That code did not work. It may have expired: ask for a new one below.' : m
  if (/invalid.*email|unable to validate email/i.test(m)) return 'That email address does not look right. Check it and try again.'
  return m || 'We could not send the email. Please try again.'
}

/**
 * The email sign-in flow, shared by every sign-in sheet: ask for an email, send a 6-digit code (the email also has a button that does the same),
 * check it automatically as soon as the sixth digit is in, and notice a sign-in that happened some other way (the button, another tab).
 */
const reasonOf = (m: string | undefined) => {
  const t = (m ?? '').toLowerCase()
  return /rate|too many|429/.test(t) ? 'rate_limited' : /time ?out|timed out/.test(t) ? 'timeout' : /expired/.test(t) ? 'expired' : /invalid|incorrect|wrong/.test(t) ? 'invalid' : /network|fetch/.test(t) ? 'network' : 'error'
}

export function useEmailSignIn({ open, onSignedIn }: { open: boolean; onSignedIn: () => void }) {
  const { api, user, resyncUser } = useApp()
  const demo = api?.mode === 'demo'
  const [step, setStep] = useState<SignInStep>('email')
  const [email, setEmail] = useState('')
  const [code, setCodeState] = useState('')
  const [busy, setBusy] = useState<null | 'sending' | 'verifying'>(null)
  const [slow, setSlow] = useState(false)
  const [err, setErr] = useState('')
  const [wait, setWait] = useState(0)
  const [shake, setShake] = useState(0)
  const finished = useRef(false)
  const onDone = useRef(onSignedIn)
  onDone.current = onSignedIn

  // reset every time the sheet opens
  useEffect(() => {
    if (open) { setStep('email'); setCodeState(''); setErr(''); setBusy(null); setSlow(false); setWait(0); finished.current = false }
  }, [open])

  useEffect(() => { if (wait <= 0) return; const id = setTimeout(() => setWait((w) => w - 1), 1000); return () => clearTimeout(id) }, [wait])
  // "still sending" after a few seconds, so the button never looks frozen
  useEffect(() => {
    if (busy !== 'sending') { setSlow(false); return }
    const id = setTimeout(() => setSlow(true), 5000)
    return () => clearTimeout(id)
  }, [busy])

  const succeed = useCallback(() => {
    if (finished.current) return
    finished.current = true
    setErr('')
    setStep('done')
    setTimeout(() => onDone.current(), 1100)
  }, [])

  // Signed in another way (the button in the email, another tab): show it and finish, instead of waiting for a code that is no longer needed.
  useEffect(() => { if (open && step === 'code' && user && !demo) succeed() }, [open, step, user, demo, succeed])
  useEffect(() => {
    if (!open || step !== 'code' || !api || demo) return
    let alive = true
    const check = async () => {
      const u = await api.getUser().catch(() => null)
      if (alive && u) { await resyncUser(); succeed() }
    }
    const id = setInterval(check, 2500)
    const onVis = () => { if (document.visibilityState === 'visible') void check() }
    document.addEventListener('visibilitychange', onVis)
    window.addEventListener('focus', onVis)
    return () => { alive = false; clearInterval(id); document.removeEventListener('visibilitychange', onVis); window.removeEventListener('focus', onVis) }
  }, [open, step, api, demo, resyncUser, succeed])

  const send = useCallback(async (isResend = false) => {
    if (!api) return
    setErr('')
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) { setErr('Enter a valid email address.'); track('auth_email_failed', { reason: 'invalid_email' }); return }
    setBusy('sending')
    noteAuthMethod('email')
    if (!isResend) track('auth_method_chosen', { method: 'email' })
    try {
      if (demo) { await api.verifyCode(email, '000000'); succeed(); return }
      await withTimeout(api.sendCode(email.trim()), SEND_TIMEOUT_MS)
      setWait(30)
      setCodeState('')
      setStep('code')
      track('auth_email_sent', { method: EMAIL_HAS_CODE ? 'code' : 'link' })
    } catch (e) {
      setErr(signInMessage((e as Error).message, 'send'))
      track('auth_email_failed', { reason: reasonOf((e as Error).message) })
      if (isResend) setStep('code')
    } finally { setBusy(null) }
  }, [api, email, demo, succeed])

  const verify = useCallback(async (value: string) => {
    if (!api || value.length !== CODE_LENGTH) return
    setErr('')
    setBusy('verifying')
    try {
      await withTimeout(api.verifyCode(email.trim(), value), SEND_TIMEOUT_MS)
      succeed()
    } catch (e) {
      setErr(signInMessage((e as Error).message, 'verify'))
      track('auth_code_failed', { reason: reasonOf((e as Error).message) })
      setCodeState('')
      setShake((n) => n + 1)
    } finally { setBusy(null) }
  }, [api, email, succeed])

  // the code is checked the moment the last digit arrives (typed, pasted or filled in by the phone's keyboard)
  const setCode = useCallback((v: string) => {
    const clean = v.replace(/\D/g, '').slice(0, CODE_LENGTH)
    setCodeState(clean)
    if (clean.length > 0) setErr('')
    if (clean.length === CODE_LENGTH) void verify(clean)
  }, [verify])

  const back = useCallback(() => { setStep('email'); setCodeState(''); setErr(''); setWait(0) }, [])

  return { demo, step, email, setEmail, code, setCode, busy, slow, err, setErr, wait, shake, send, back }
}
