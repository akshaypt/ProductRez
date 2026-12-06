import { useMemo, useState, type ReactNode } from 'react'
import type { ScoreReport } from '@ats'
import type { Api, LatestScan } from '../../lib/types'
import { Icon } from '../Icon'
import { Radar, Ring, tone, useCount } from './charts'
import { PayCard } from './PayCard'
import { NextMove } from './NextMove'
import { ArrowsClockwise, Scan, SealCheck, Target, TrendUp } from '@phosphor-icons/react'
import { BulletsPanel, FixList, SkillsPanel, StandingPanel } from './Panels'
import { isWeakBullet } from '../../lib/bullets'

type Tab = 'fix' | 'bullets' | 'skills' | 'standing' | 'match'

const GRADE: Record<ScoreReport['grade'], { l: string; c: string }> = {
  ship: { l: 'Ready to ship', c: 'good' },
  beta: { l: 'Nearly there', c: 'info' },
  alpha: { l: 'Needs iteration', c: 'warn' },
  prototype: { l: 'Rebuild the core', c: 'bad' },
}

type Tone = 'good' | 'info' | 'warn' | 'bad'

/** One vital sign: what it measures, the number, a bar toward full (with the target marked where there is one) and a plain next step. */
function Vital({ tone: t, icon, label, value, unit, fill, target, hint }: { tone: Tone; icon: ReactNode; label: string; value: ReactNode; unit?: string; fill: number; target?: number; hint: string }) {
  const pct = Math.max(3, Math.min(100, Math.round(fill)))
  return (
    <div className={`sd-vital ${t}`}>
      <div className="sd-vital-h"><span className="sd-vital-i" aria-hidden="true">{icon}</span><span>{label}</span></div>
      <div className="sd-vital-v"><b>{value}</b>{unit && <em>{unit}</em>}</div>
      <div className="sd-vital-bar" role="img" aria-label={`${label}: ${pct} out of 100`}><i style={{ width: `${pct}%` }} />{target !== undefined && <u style={{ left: `${target}%` }} title="Target" />}</div>
      <small>{hint}</small>
    </div>
  )
}

/** The signed-in score page: the score, what the market pays, the numbers behind them, then the detail in tabs. */
export function ScoreDashboard({ report, scan, api, signedIn, onFix, onUpload }: { report: ScoreReport; scan: LatestScan; api: Api | null; signedIn: boolean; onFix: () => void; onUpload: () => void }) {
  const [tab, setTab] = useState<Tab>('fix')
  // A picture of the scores only: no name, no resume text.
  const n = useCount(report.overall)
  // Reports saved before the PM-fit flag existed: a background other than a practising PM means a resume from outside product.
  const isPm = report.contextUsed.isPmResume ?? report.contextUsed.background === 'practicing_pm'
  const g = isPm ? GRADE[report.grade] : { l: 'Not a PM resume yet', c: 'warn' }
  // One plain sentence instead of the engine's long calibration note: what this score means for the roles they picked.
  const LVL: Record<string, string> = { apm: 'APM', pm: 'PM', senior: 'Senior PM', lead: 'Lead / Group PM' }
  const role = LVL[report.contextUsed.level] ?? 'PM'
  const co = scan.picks.company ? (scan.picks.company === scan.picks.company.toUpperCase() ? scan.picks.company : scan.picks.company.toLowerCase()) : null
  const at = co ? ` at ${co}` : ''
  const verdictLine = !isPm
    ? 'Your resume does not show product work yet, so it is scored against entry-level PM roles.'
    : ({ ship: `Ready to send for ${role} roles${at}.`, beta: `A few fixes from ready for ${role} roles${at}.`, alpha: `Needs work before you apply for ${role} roles${at}.`, prototype: `Not ready yet for ${role} roles${at}. Start with the fixes below.` } as Record<string, string>)[report.grade] ?? report.headline
  const potential = Math.min(100 - report.overall, report.findings.reduce((s, f) => s + f.gain, 0))
  const lift = potential >= 1 ? Math.min(100, Math.round(report.overall + potential)) : null
  const st = report.stats
  const proven = report.competencies.filter((c) => c.proven).length
  const ats = report.dimensions.find((d) => d.id === 'ats_hygiene')?.score ?? 0
  const toFix = useMemo(() => report.bullets.filter(isWeakBullet).length, [report.bullets])
  const when = new Date(scan.updatedAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
  const meta = [scan.picks.level, scan.picks.track, scan.picks.company].filter(Boolean) as string[]
  const km = report.keywordMatch

  const tabs: [Tab, string, number | null][] = [
    ['fix', 'Fix list', report.findings.length],
    ['bullets', 'Bullets', toFix || null],
    ['skills', 'Skills', null],
    ['standing', 'Standing', null],
    ...(km ? [['match', `Job match ${km.percent}%`, null] as [Tab, string, number | null]] : []),
  ]

  return (
    <div className="sd" data-testid="report">
      <header className="sd-head">
        <div className="sd-title">
          <span className="sd-eyebrow"><i aria-hidden="true" />Latest check · {when}</span>
          <h1>PM Resume Score</h1>
          <div className="sd-ctx">
            <span className="sd-ctx-file" title={scan.fileName}><Icon name="file" size={14} /><span>{scan.fileName}</span></span>
            {meta.length > 0 && <span className="sd-ctx-picks">{meta.map((m) => <span key={m}>{m}</span>)}</span>}
          </div>
        </div>
        <div className="sd-actions">
          <button type="button" className="sd-qbtn" onClick={onUpload} title="Upload an updated or different resume to score it again"><ArrowsClockwise size={17} weight="bold" aria-hidden="true" /><span>Rescore</span></button>
        </div>
      </header>

      <NextMove report={report} api={api} isPm={isPm} lift={lift} weak={toFix} onWriter={onFix} />

      <div className="sd-hero">
        <section className="sd-card sd-scorecard" aria-label="Your score">
          <div className="sd-score-top">
            <Ring value={report.overall} ghost={potential} size={136} stroke={12} label={`Overall score ${report.overall} out of 100`}>
              <div className="sd-score-n"><b>{n}</b><small>/ 100</small></div>
            </Ring>
            <div className="sd-score-txt">
              <span className={`sd-pill ${g.c} big`}>{g.l}</span>
              <p className="sd-verdict-line">{verdictLine}</p>
              {lift ? <span className="sd-lift"><Icon name="up" size={14} strokeWidth={3} style={{ marginTop: 2, flex: 'none' }} /> <span>Fixes below could take this to&nbsp;<b>{lift}</b></span></span> : <span className="sd-lift ok"><Icon name="check" size={14} strokeWidth={3} /> Nothing big left to fix</span>}
            </div>
          </div>
          <Radar dims={report.dimensions} />
        </section>

        <PayCard report={report} api={api} signedIn={signedIn} />
      </div>

      <div className="sd-stats">
        {(() => {
          const bp = st.bullets ? (st.bulletsWithMetrics / st.bullets) * 100 : 0
          const nSkills = report.competencies.length
          const sp = (proven / Math.max(1, nSkills)) * 100
          const pr = report.marketStanding.percentile
          return (<>
            <Vital tone={bp >= 50 ? 'good' : bp >= 30 ? 'warn' : 'bad'} icon={<Target size={15} weight="bold" />} label="Bullets with numbers"
              value={st.bulletsWithMetrics} unit={`/${st.bullets}`} fill={bp} target={50}
              hint={bp >= 50 ? 'On target: half or more' : `Aim for ${Math.ceil(st.bullets / 2)} or more`} />
            <Vital tone={sp >= 75 ? 'good' : sp >= 50 ? 'warn' : 'bad'} icon={<SealCheck size={15} weight="bold" />} label="PM skills proven"
              value={proven} unit={`/${nSkills}`} fill={sp}
              hint={proven === nSkills ? 'Every skill backed by results' : `${nSkills - proven} still need proof`} />
            <Vital tone={pr >= 75 ? 'good' : pr >= 50 ? 'info' : pr >= 30 ? 'warn' : 'bad'} icon={<TrendUp size={15} weight="bold" />} label="Where you rank"
              value={pr >= 50 ? `Top ${Math.max(1, 100 - pr)}%` : `Beats ${pr}%`} fill={pr}
              hint={isPm ? `Among ${role} applicants` : 'Among entry-level PM applicants'} />
            <Vital tone={ats >= 85 ? 'good' : ats >= 65 ? 'warn' : 'bad'} icon={<Scan size={15} weight="bold" />} label="ATS readability"
              value={ats >= 85 ? 'Clean' : ats >= 65 ? 'Mostly clean' : 'Needs work'} fill={ats}
              hint={`${ats}/100 on ATS checks`} />
          </>)
        })()}
      </div>

      <div className="sd-tabs" role="tablist" aria-label="Report sections">
        {tabs.map(([k, l, c]) => (
          <button key={k} role="tab" type="button" aria-selected={tab === k} onClick={() => setTab(k)}>
            {l}{c ? <span className="sd-count">{c}</span> : null}
          </button>
        ))}
      </div>

      <div role="tabpanel" className="sd-panel">
        {tab === 'fix' && <FixList findings={report.findings} />}
        {tab === 'bullets' && <BulletsPanel bullets={report.bullets} />}
        {tab === 'skills' && <SkillsPanel report={report} />}
        {tab === 'standing' && <StandingPanel report={report} />}
        {tab === 'match' && km && (
          <div className="sd-match">
            <div className="sd-sec-h"><h3>Keywords from the job description</h3><span>Only add what is true, inside real bullets.</span></div>
            <div className="sd-kw">
              {[...km.matchedInBullets, ...km.matchedSkillsOnly].map((w) => <span key={w} className="sd-pill good">{w}</span>)}
              {km.missing.map((w) => <span key={w} className="sd-pill bad">{w}</span>)}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

export { tone }
