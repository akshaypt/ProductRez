import { useEffect, useState, type ReactNode } from 'react'
import { track } from '../lib/analytics'
import type { LastPayment, LatestScan } from '../lib/types'
import { Link, useNavigate } from 'react-router-dom'
import { CONTACT_EMAIL } from '../data/site'
import { useApp } from '../state/app'
import { AuthPrompt } from '../components/Paywall'
import { installSteps, useInstall } from '../components/InstallPrompt'
import { planName } from '../data/plans'
import { ProBadge } from '../components/ProBadge'
import { formatMoney } from '../lib/pricing'
import { LEVELS } from '../lib/g/data'
import '../styles/account.css'
import { formatDate } from '../lib/util'
import { Icon } from '../components/Icon'
import { PageLoader } from '../components/Loader'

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
  // The plan row says what was paid; wait for it so the row does not change from "Started" to "Bought … · ₹999" under the reader.
  const [payDone, setPayDone] = useState(false)
  useEffect(() => { if (api && user && ent.active) api.getLastPayment().then(setPay).catch(() => {}).finally(() => setPayDone(true)) }, [api, user, ent.active])
  if (!ready || (user && ent.active && !payDone)) return <div className="page"><PageLoader /></div>
  if (!user) return <div className="page"><AuthPrompt title="You’re not signed in" body="Sign in to see your plan and settings." onSignIn={() => openAuth()} /></div>
  const lifetime = ent.plan === 'lifetime'
  const left = ent.expiresAt ? Math.max(0, Math.ceil((new Date(ent.expiresAt).getTime() - Date.now()) / 86_400_000)) : null
  const bought = pay?.paidAt ?? ent.activatedAt ?? null
  const money = pay ? formatMoney(pay.amountPaise, pay.currency) : null
  const day = (d: string) => new Date(d).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
  return (
    <div className="page">
      <div className="page-head"><div><h1>Account</h1><p>Your plan, settings and data.</p></div></div>
      <div className="set">
        <section className="set-group" aria-labelledby="set-plan">
          <h2 id="set-plan">Your plan</h2>
          <div className="set-card">
            {ent.active ? (
              <Row title={<span className="set-pro"><ProBadge size="md" />{planName(ent.plan)}</span>}
                desc={<>{bought ? `${pay ? 'Bought' : 'Started'} ${formatDate(bought)}` : 'Active'}{money && ` · ${money}`} · {lifetime ? 'never expires' : <>until {formatDate(ent.expiresAt)}{left !== null && ` (${left} ${left === 1 ? 'day' : 'days'} left)`}</>}</>}>
                {!lifetime && <Link className="btn ghost" to="/pricing">Extend plan</Link>}
              </Row>
            ) : (
              <Row title="Free plan" desc="Resume score and PM Library. Pro adds the Resume Builder and Early Access Jobs.">
                <Link className="btn" to="/pricing">Upgrade to Pro</Link>
              </Row>
            )}
            <Row title="Email" desc={<span className="ph-mask">{user.email}</span>}>
              <button className="btn ghost" onClick={async () => { await api?.signOut(); toast('Signed out'); nav('/') }}>Sign out</button>
            </Row>
          </div>
        </section>

        <section className="set-group" aria-labelledby="set-pref">
          <h2 id="set-pref">Preferences</h2>
          <div className="set-card">
            <Row title={<label htmlFor="exp">Experience level</label>} desc="Used for your score, job filters and templates.">
              <select id="exp" className="select" value={prefs.stage} onChange={(e) => setPrefs({ stage: e.target.value as typeof prefs.stage })}>{LEVELS.map((l) => <option key={l.v} value={l.v}>{l.label}</option>)}</select>
            </Row>
            <Row title="Theme" desc="Follow your device, or stay light or dark.">
              <div className="seg" role="group" aria-label="Theme">{(['system', 'light', 'dark'] as const).map((t) => <button key={t} aria-pressed={prefs.theme === t} onClick={() => setPrefs({ theme: t })}>{t[0].toUpperCase() + t.slice(1)}</button>)}</div>
            </Row>
            <Row title="Install the app" desc={installed ? 'Installed on this device.' : 'Full screen, faster, and works on a weak connection.'}
              below={steps && !canInstall && (() => { const h = installSteps(); return <div className="install-steps" role="note"><b>Install on {h.browser}</b><ol>{h.steps.map((t) => <li key={t}>{t}</li>)}</ol></div> })()}>
              {installed ? <span className="set-done"><Icon name="check" size={16} /> Installed</span>
                : <button className="btn ghost" aria-label="Install ProductRez" onClick={() => (canInstall ? void install('account') : setSteps(true))}><Icon name="download" size={16} /> Install</button>}
            </Row>
          </div>
        </section>

        <section className="set-group" aria-labelledby="set-data">
          <h2 id="set-data">Your data</h2>
          <div className="set-card">
            <Row title="Saved resume" desc={scan
              ? <><span className="ph-mask">{scan.fileName}</span> · scored {Math.round(scan.report.overall)}/100 · {day(scan.updatedAt)}<small>We keep the parsed text and score, never the file.</small></>
              : 'Nothing saved yet. Your latest resume check appears here.'}>
              {scan && <>
                <Link className="btn ghost" to="/score">View</Link>
                <button className="btn ghost danger" aria-label="Delete saved resume" onClick={async () => { try { await api?.deleteLatestScan(); track('saved_resume_deleted'); setScan(null); toast('Saved resume deleted') } catch { toast('Could not delete it. Try again.', 'err') } }}>Delete</button>
              </>}
            </Row>
            <Row title="Help" desc={`Questions or something broken? Write to ${CONTACT_EMAIL}.`}>
              <a className="btn ghost" href={`mailto:${CONTACT_EMAIL}`}>Email us</a>
            </Row>
            <Row title="Delete account" desc={<>Removes your account, saved resume, scores and progress.{ent.active && ' Your paid plan is lost.'} This cannot be undone.</>}
              below={del && (
                <div className="set-confirm">
                  <label className="field"><span className="label">Type DELETE to confirm</span><input className="input" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="off" /></label>
                  <div className="row" style={{ gap: 10 }}>
                    <button className="btn ghost" onClick={() => { setDel(false); setConfirm('') }}>Cancel</button>
                    <button className="btn" style={{ background: 'var(--red)', borderColor: 'var(--red)', color: '#fff' }} disabled={confirm !== 'DELETE' || busy} onClick={async () => { setBusy(true); try { await api?.deleteAccount(); track('account_deleted'); toast('Your account was deleted') } catch (e) { toast(e instanceof Error ? e.message : 'Could not delete the account', 'err') } finally { setBusy(false) } }}>{busy ? 'Deleting…' : 'Delete permanently'}</button>
                  </div>
                </div>
              )}>
              {!del && <button className="btn ghost danger" onClick={() => setDel(true)}>Delete account</button>}
            </Row>
          </div>
          <nav className="set-links" aria-label="Legal">{[['/privacy', 'Privacy'], ['/terms', 'Terms']].map(([to, t]) => <Link key={to} to={to}>{t}</Link>)}</nav>
        </section>
      </div>
    </div>
  )
}

/** One settings row: what it is on the left, its control on the right (Rezi, Linear, Stripe). */
function Row({ title, desc, children, below }: { title: ReactNode; desc: ReactNode; children?: ReactNode; below?: ReactNode }) {
  return (
    <div className="set-row">
      <div className="set-main">
        <div className="set-txt"><h3>{title}</h3><p>{desc}</p></div>
        {children && <div className="set-ctl">{children}</div>}
      </div>
      {below}
    </div>
  )
}
