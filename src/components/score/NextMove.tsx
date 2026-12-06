import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowRight, Briefcase, Lightning, NotePencil, Sparkle } from '@phosphor-icons/react'
import type { ScoreReport } from '@ats'
import type { Api, Job } from '../../lib/types'
import { useApp } from '../../state/app'
import { track } from '../../lib/analytics'
import { tone } from './charts'

// The one next step after a score, and the moment someone is most ready to upgrade.
// A green score (80+, the ring's own colour) means the resume is ready: the move is to apply, so it points to Jobs.
// Anything lower means the resume is the bottleneck: it points to the Writer, with the score the fixes could reach.

const initials = (s: string) => s.replace(/[^A-Za-z0-9 ]/g, '').trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase() || '·'

export function NextMove({ report, api, isPm, lift, weak, onWriter }: { report: ScoreReport; api: Api | null; isPm: boolean; lift: number | null; weak: number; onWriter: () => void }) {
  const { ent } = useApp()
  const nav = useNavigate()
  const ready = isPm && report.overall >= 80
  const pro = ent.active
  const [roles, setRoles] = useState<Job[]>([])
  const [live, setLive] = useState<number | null>(null)

  useEffect(() => {
    if (!ready || !api) return
    let on = true
    const top = pro
      ? api.listJobs().then((js) => js.filter((j) => j.match).sort((a, b) => (b.match!.score - a.match!.score)).slice(0, 3))
      : api.peekMatches()
    top.then((r) => on && setRoles(r)).catch(() => {})
    api.jobCounts().then((c) => on && setLive(c.total)).catch(() => {})
    return () => { on = false }
  }, [ready, api, pro])

  const go = () => {
    track('report_next_clicked', { target: ready ? 'jobs' : 'writer', score: report.overall, pro })
    if (ready) nav('/jobs'); else onWriter()
  }

  const best = roles[0]
  const cta = ready ? (pro ? 'See my matched roles' : 'Unlock my matched roles') : pro ? 'Fix it in the Writer' : 'Unlock the Writer'
  const fine = pro ? 'Included in your Pro plan' : 'Pro · one payment, never renews'

  return (
    <section className={'nm ' + (ready ? 'nm-jobs' : 'nm-writer')} aria-label="Your next move">
      <div className="nm-glow" aria-hidden="true" />
      <div className="nm-copy">
        <span className="nm-eye"><Sparkle size={13} weight="fill" aria-hidden="true" />Your next move</span>
        {ready ? (
          <>
            <h2>Your resume is ready. Put it to work.</h2>
            <p>{live ? <><b>{live}</b> live PM roles from company job boards, ranked against this resume.</> : 'Fresh PM roles from company job boards, ranked against this resume.'}</p>
          </>
        ) : (
          <>
            <h2>{lift ? <>Take this from <span style={{ color: tone(report.overall) }}>{report.overall}</span> to <span className="nm-hi">{lift}</span>.</> : 'Make every bullet land.'}</h2>
            <p>{weak > 0 ? <>Rewrite your <b>{weak}</b> weak bullet{weak > 1 ? 's' : ''} with the coach, then download an ATS-safe PDF.</> : 'Rewrite bullets with the coach, then download an ATS-safe PDF.'}</p>
          </>
        )}
      </div>

      <div className="nm-vis" aria-hidden="true">
        {ready ? (
          best ? (
            <div className="nm-roles">
              <span className="nm-stack">{roles.map((r) => <i key={r.id}>{initials(r.company)}</i>)}</span>
              <span className="nm-role"><b>{best.title}</b><small>{best.company}</small></span>
              {best.match && <span className="nm-match">{Math.round(best.match.score)}% match</span>}
            </div>
          ) : (
            <div className="nm-roles"><span className="nm-ico"><Briefcase size={22} weight="duotone" /></span><span className="nm-role"><b>Early access PM roles</b><small>Updated twice a day</small></span></div>
          )
        ) : (
          <div className="nm-jump">
            <span className="nm-n" style={{ color: tone(report.overall), borderColor: tone(report.overall) }}>{report.overall}</span>
            <span className="nm-track"><i /></span>
            <span className="nm-n to">{lift ?? '↑'}</span>
          </div>
        )}
      </div>

      <div className="nm-act">
        <button type="button" className="nm-btn" onClick={go}>
          {ready ? <Briefcase size={18} weight="bold" aria-hidden="true" /> : <NotePencil size={18} weight="bold" aria-hidden="true" />}
          <span>{cta}</span>
          <ArrowRight size={17} weight="bold" className="nm-arr" aria-hidden="true" />
        </button>
        <span className="nm-fine">{!pro && <Lightning size={12} weight="fill" aria-hidden="true" />}{fine}</span>
      </div>
    </section>
  )
}
