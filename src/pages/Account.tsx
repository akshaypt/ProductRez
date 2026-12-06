import { useEffect, useState } from 'react'
import { track } from '../lib/analytics'
import type { LastPayment, LatestScan } from '../lib/types'
import { Link, useNavigate } from 'react-router-dom'
import { CONTACT_EMAIL } from '../data/site'
import { useApp } from '../state/app'
import { AuthPrompt } from '../components/Paywall'
import { installSteps, useInstall } from '../components/InstallPrompt'
import { planName } from '../data/plans'
import { formatMoney } from '../lib/pricing'
import { LEVELS } from '../lib/g/data'
import '../styles/account.css'
import { formatDate } from '../lib/util'
import { Icon } from '../components/Icon'

export default function Account() {
  const { user, ent, api, prefs, setPrefs, openAuth, toast, ready } = useApp()
  const { canInstall, install, installed, ios } = useInstall()
  const [del, setDel] = useState(false)
  const [confirm, setConfirm] = useState('')
  const [busy, setBusy] = useState(false)
  const nav = useNavigate()
  const [scan, setScan] = useState<LatestScan | null>(null)
  const [pay, setPay] = useState<LastPayment | null>(null)
  const [steps, setSteps] = useState(false)
  useEffect(() => { if (api && user) api.getLatestScan().then(setScan).catch(() => {}) }, [api, user])
  useEffect(() => { if (api && user && ent.active) api.getLastPayment().then(setPay).catch(() => {}) }, [api, user, ent.active])
  if (!ready) return <div className="page"><div className="skeleton" style={{ height: 240 }} /></div>
  if (!user) return <div className="page"><AuthPrompt title="You’re not signed in" body="Sign in to see your plan and settings." onSignIn={() => openAuth()} /></div>
  return (
    <div className="page" style={{ maxWidth: 760 }}>
      <div className="page-head"><div><h1 style={{ fontSize: 'clamp(2rem,4.5vw,3rem)' }}>Account</h1><p className="ph-mask">{user.email}</p></div></div>
      <div className="stack">
        <div className="card stack plan-card">
          <h3>Your plan</h3>
          {ent.active ? (() => {
            const lifetime = ent.plan === 'lifetime'
            const left = ent.expiresAt ? Math.max(0, Math.ceil((new Date(ent.expiresAt).getTime() - Date.now()) / 86_400_000)) : null
            const bought = pay?.paidAt ?? ent.activatedAt ?? null
            const money = pay ? formatMoney(pay.amountPaise, pay.currency) : null
            return (
              <>
                <div className="row" style={{ gap: 10 }}><span className="chip good">{planName(ent.plan)}</span><span className="muted">Current plan · active</span></div>
                <dl className="plan-facts">
                  <div><dt>{pay ? 'Purchased on' : 'Started on'}</dt><dd>{bought ? formatDate(bought) : 'Not recorded'}</dd></div>
                  {money && <div><dt>Amount paid</dt><dd>{money}</dd></div>}
                  <div><dt>{lifetime ? 'Valid until' : 'Active until'}</dt><dd>{lifetime ? 'Never expires' : <>{formatDate(ent.expiresAt)}{left !== null && <span className="muted"> · {left} {left === 1 ? 'day' : 'days'} left</span>}</>}</dd></div>
                </dl>
                {!lifetime && <Link className="btn" to="/pricing" style={{ alignSelf: 'flex-start' }}>Extend plan</Link>}
              </>
            )
          })() : (
            <>
              <div className="row" style={{ gap: 10 }}><span className="chip">Free</span><span className="muted">Current plan</span></div>
              <p className="muted">Free resume score and PM Library. Pro adds the Writer and Early Access Jobs.</p>
              <Link className="btn" to="/pricing" style={{ alignSelf: 'flex-start' }}>Unlock everything</Link>
            </>
          )}
        </div>
        <div className="card stack">
          <h3>Preferences</h3>
          <div className="field"><span className="label">Currency for pay</span><div className="seg" role="group" aria-label="Currency">{(['INR', 'USD'] as const).map((c) => <button key={c} aria-pressed={prefs.currency === c} onClick={() => setPrefs({ currency: c })}>{c === 'INR' ? '₹ INR' : '$ USD'}</button>)}</div><span className="faint" style={{ fontSize: '0.85rem' }}>Used for pay bands in your next resume check. Left unset, we read it from your resume.</span></div>
          <div className="field"><label className="label" htmlFor="exp">Experience level</label><select id="exp" className="select" value={prefs.stage} onChange={(e) => setPrefs({ stage: e.target.value as typeof prefs.stage })}>{LEVELS.map((l) => <option key={l.v} value={l.v}>{l.label}</option>)}</select><span className="faint" style={{ fontSize: '0.85rem' }}>The same levels are used when you score a resume, filter jobs and pick a resume template.</span></div>
          <div className="field"><span className="label">Theme</span><div className="seg" role="group" aria-label="Theme">{(['system', 'light', 'dark'] as const).map((t) => <button key={t} aria-pressed={prefs.theme === t} onClick={() => setPrefs({ theme: t })}>{t[0].toUpperCase() + t.slice(1)}</button>)}</div></div>
        </div>
        <div className="card stack">
          <h3>Saved resume</h3>
          {scan ? (
            <>
              <p className="muted" style={{ overflowWrap: 'anywhere' }}><b>{scan.fileName}</b> · scored {scan.report.overall}/100 · saved {new Date(scan.updatedAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}</p>
              <p className="faint" style={{ fontSize: '0.88rem' }}>We keep one resume check: the parsed resume and its score, never the file. A new upload replaces it.</p>
              <div className="row" style={{ gap: 10, flexWrap: 'wrap' }}>
                <Link className="btn ghost" to="/score">View report</Link>
                <button className="btn ghost" style={{ color: 'var(--red)', borderColor: 'var(--red)' }} onClick={async () => { try { await api?.deleteLatestScan(); track('saved_resume_deleted'); setScan(null); toast('Saved resume deleted') } catch { toast('Could not delete it. Try again.', 'err') } }}>Delete saved resume</button>
              </div>
            </>
          ) : (
            <p className="muted">Nothing saved yet. Your latest resume check appears here once you score a resume.</p>
          )}
        </div>
        <div className="card stack install-card">
          <h3>Install the app</h3>
          {installed ? <p className="row" style={{ gap: 8 }}><Icon name="check" size={16} /> ProductRez is installed on this device.</p> : (
            <>
              <p className="muted">Opens full screen like an app, loads faster and keeps working with a weak connection.</p>
              <button className="btn" style={{ alignSelf: 'flex-start' }} onClick={() => (canInstall ? void install('account') : setSteps(true))}><Icon name="download" size={18} /> Install ProductRez</button>
              {steps && !canInstall && (() => { const h = installSteps(); return <div className="install-steps" role="note"><b>Install on {h.browser}</b><ol>{h.steps.map((t) => <li key={t}>{t}</li>)}</ol></div> })()}
            </>
          )}
        </div>
        <div className="card stack">
          <h3>Help &amp; legal</h3>
          <p className="muted">Questions or something broken? Email <a href={`mailto:${CONTACT_EMAIL}`} style={{ display: 'inline-flex', minHeight: 44, alignItems: 'center' }}><b>{CONTACT_EMAIL}</b></a>.</p>
          <div className="row" style={{ gap: 4, flexWrap: 'wrap' }}>{[['/methodology', 'How scoring works'], ['/privacy', 'Privacy'], ['/terms', 'Terms']].map(([to, t]) => <Link key={to} to={to} style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44, padding: '0 10px 0 0' }}>{t}</Link>)}</div>
        </div>
        <button className="btn ghost" onClick={async () => { await api?.signOut(); toast('Signed out'); nav('/') }}>Sign out</button>
        <div className="card stack">
          <h3>Delete account</h3>
          <p className="muted">Permanently removes your account, saved resumes, scores and progress. {ent.active && 'Your paid plan is lost and cannot be restored. '}This cannot be undone.</p>
          {!del ? (
            <button className="btn ghost" style={{ alignSelf: 'flex-start', color: 'var(--red)', borderColor: 'var(--red)' }} onClick={() => setDel(true)}>Delete my account…</button>
          ) : (
            <div className="stack">
              <label className="field"><span className="label">Type DELETE to confirm</span><input className="input" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="off" /></label>
              <div className="row" style={{ gap: 10 }}>
                <button className="btn ghost" onClick={() => { setDel(false); setConfirm('') }}>Cancel</button>
                <button className="btn" style={{ background: 'var(--red)', color: '#fff' }} disabled={confirm !== 'DELETE' || busy} onClick={async () => { setBusy(true); try { await api?.deleteAccount(); track('account_deleted'); toast('Your account was deleted') } catch (e) { toast(e instanceof Error ? e.message : 'Could not delete the account', 'err') } finally { setBusy(false) } }}>{busy ? 'Deleting…' : 'Delete permanently'}</button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
