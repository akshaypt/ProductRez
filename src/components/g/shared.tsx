import { SignInDialog } from '../auth/SignInDialog'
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

/** Sign-in dialog on the marketing pages: the shared dialog, noting when a fresh resume check will be saved. */
export function GAuth({ open, title, onClose, onDone, theme }: { open: boolean; title: string; onClose: () => void; onDone: () => void; theme?: 'light' | 'dark' }) {
  const saved = open && !!analysisStore.get()
  return <SignInDialog open={open} title={title} onClose={onClose} onDone={onDone} theme={theme} note={saved ? 'Your resume check will be saved to your account.' : undefined} />
}
