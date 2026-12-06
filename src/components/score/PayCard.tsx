import { useEffect, useMemo, useRef, useState } from 'react'
import type { CompensationReport, ScoreReport } from '@ats'
import type { Api } from '../../lib/types'
import { Icon } from '../Icon'
import { PayChart } from './PayChart'
import { money, parseAmount, splitLabel, unitName } from '../../lib/pay'

type Status = 'idle' | 'saving' | 'saved' | 'error'
type Lvl = 'apm' | 'pm' | 'senior' | 'lead'

const LEVELS: [Lvl, string, string][] = [['apm', 'APM', 'Entry level'], ['pm', 'PM', 'Product Manager'], ['senior', 'Senior', 'Senior PM'], ['lead', 'Lead', 'Lead / Group PM']]
/** What each level usually asks for, so exploring a higher level is shown for what it is: a look ahead, not a claim about the resume. */
const EXPECT: Record<Lvl, string> = { apm: '0 to 2 years', pm: '2 to 5 years', senior: '5 to 8 years', lead: '8 or more years' }
const pmYearsOf = (r: ScoreReport): number => {
  const months = r.parsed.experience.filter((x) => /\b(product (manager|owner|lead|head)|apm|gpm|cpo|founder)\b|\bpm\b/i.test(x.title) && !/\b(project|program|programme|portfolio)\b/i.test(x.title)).reduce((s, x) => s + (x.months ?? 0), 0)
  return Math.round((months / 12) * 10) / 10
}
/** How each level reads inside a sentence. */
const LVL_NAME: Record<Lvl, string> = { apm: 'entry-level PM', pm: 'PM', senior: 'Senior PM', lead: 'Lead / Group PM' }
const CUR_TONE: Record<string, string> = { significantly_underpaid: 'bad', underpaid: 'warn', decent: 'info', good: 'good', top_of_band: 'good' }
const EXP_TONE: Record<string, string> = { easy: 'info', achievable: 'good', stretch: 'warn', inflated: 'bad' }
/** The engine's labels ("Inflated for Selected Cohort") are for people already in PM. Someone asking about a move into product gets plainer words. */
const ENTRY_ASK: Record<string, string> = { easy: 'Room to ask for more', achievable: 'Realistic for entry-level PM', stretch: 'Top of the entry-level range', inflated: 'Above entry-level PM pay' }
/** "Underpaid (Bottom Quartile)" → "Underpaid": the row detail already says where in the range. */
const plain = (label: string) => { const t = splitLabel(label)[0].replace(/\s*\(.*?\)\s*/g, ' ').trim(); return t.charAt(0) + t.slice(1).toLowerCase() }

/**
 * For someone who is not in a PM role yet, "underpaid" would be a verdict on the wrong job. Their current pay is shown against the
 * entry-level PM band instead, in plain words, and a move into product is flagged honestly when it may start lower.
 */
const entryVerdict = (p: number): { label: string; tone: string; hint?: string } =>
  p <= 25 ? { label: 'Below entry-level PM pay', tone: 'info' }
  : p <= 65 ? { label: 'In line with entry-level PM pay', tone: 'good' }
  : p <= 85 ? { label: 'Above entry-level PM pay', tone: 'info' }
  : { label: 'Well above entry-level PM pay', tone: 'warn', hint: 'A move into PM may start below your current pay' }

/** Where the market pays, where the person is, and where they want to be. Current and expected pay are saved to the account. */
export function PayCard({ report, api, signedIn }: { report: ScoreReport; api: Api | null; signedIn: boolean }) {
  const ctx = report.contextUsed
  // Reports saved before the PM-fit flag existed: a background other than a practising PM means a resume from outside product.
  const isPm = ctx.isPmResume ?? ctx.background === 'practicing_pm'
  const startLvl: Lvl = isPm ? (ctx.level as Lvl) : 'apm'
  const cur$ = report.compensation.currency
  const [lvl, setLvl] = useState<Lvl>(startLvl)
  // Looking at a level other than the one this resume was scored for is a what-if, so no claim is made that the resume supports that pay.
  const exploring = lvl !== startLvl
  const [cur, setCur] = useState('')
  const [exp, setExp] = useState('')
  const [dirty, setDirty] = useState(false)
  const [status, setStatus] = useState<Status>('idle')
  const [otherCur, setOtherCur] = useState(false)
  const [cmp, setCmp] = useState<CompensationReport | null>(null)
  const [why, setWhy] = useState(false)
  const loaded = useRef(false)

  const curN = parseAmount(cur)
  const expN = parseAmount(exp)
  const curBad = cur.trim() !== '' && curN === null
  const expBad = exp.trim() !== '' && expN === null

  // Load what was saved last time.
  useEffect(() => {
    if (!api || !signedIn) { loaded.current = true; return }
    let alive = true
    api.getPay().then((p) => {
      if (!alive) return
      if (p && p.currency === cur$) { setCur(p.current === null ? '' : String(p.current)); setExp(p.expected === null ? '' : String(p.expected)) }
      else if (p) setOtherCur(true)
    }).catch(() => {}).finally(() => { loaded.current = true })
    return () => { alive = false }
  }, [api, signedIn, cur$])

  // Work out the band and the comparison whenever the numbers or the level being looked at change.
  const needsCompute = curN !== null || expN !== null || lvl !== ctx.level
  useEffect(() => {
    if (!needsCompute) { setCmp(null); return }
    let alive = true
    void import('@ats').then((eng) => {
      if (!alive) return
      setCmp(eng.compareSalaryExpectations({ ...report, contextUsed: { ...report.contextUsed, level: lvl } }, { currentSalary: curN ?? undefined, expectedSalary: expN ?? undefined }))
    })
    return () => { alive = false }
  }, [report, curN, expN, lvl, needsCompute])

  // Save a moment after the person stops typing.
  useEffect(() => {
    if (!dirty || !api || !signedIn || curBad || expBad) return
    setStatus('saving')
    const t = setTimeout(() => {
      api.savePay({ currency: cur$, current: curN, expected: expN }).then(() => { setStatus('saved'); setDirty(false) }).catch(() => setStatus('error'))
    }, 700)
    return () => clearTimeout(t)
  }, [dirty, api, signedIn, cur$, curN, expN, curBad, expBad])

  const comp = cmp ?? report.compensation
  const c = comp.comparison?.currentSalary
  const e = comp.comparison?.expectedSalary
  const fit = exploring ? null : comp.resumeCalibratedBand
  const band = comp.marketBand
  const cohort = useMemo(() => comp.cohortLabel.split('·').map((x) => x.trim()), [comp.cohortLabel])
  const label = cur$ === 'INR' ? 'CTC' : 'pay'
  const unit = unitName(cur$)
  const lvlName = LVL_NAME[lvl]
  const entry = c && !isPm ? entryVerdict(c.percentileInBand) : null
  const pmYears = useMemo(() => pmYearsOf(report), [report])
  // Past either end of the band the ring can only say 1 or 99, so say how far outside it the amount is.
  const outside = (amount: number) =>
    amount > band.max ? `${money(cur$, amount - band.max)} above the high end` : amount < band.min ? `${money(cur$, band.min - amount)} below the low end` : ''
  // Where an amount sits among 100 people at this level, in plain words (a percentile without the word).
  const people = (p: number) => p >= 99 ? `That is more than almost every ${lvlName} earns.` : p <= 1 ? `That is less than almost every ${lvlName} earns.` : `That is more than ${p} of 100 ${lvlName}s earn.`
  const typical = money(cur$, band.median)
  // One fact per row, in a few words: how far the amount is from typical pay (or the raise it asks for).
  const vsTypical = (amount: number) => {
    const gap = Math.round(amount - band.median)
    return outside(amount) || (Math.abs(gap) < band.median * 0.02 ? 'About typical pay' : `${money(cur$, Math.abs(gap))} ${gap > 0 ? 'above' : 'below'} typical`)
  }
  const fitHigh = comp.resumeCalibratedBand.high
  const curWhy = (v: string, gap: number) =>
    v === 'significantly_underpaid' || v === 'underpaid' ? `You earn ${money(cur$, Math.abs(gap))} less than the typical ${typical}. There is room to ask for more on your next move.`
    : v === 'decent' ? `You are paid about what is typical (${typical}) for this role.`
    : v === 'good' ? `You earn ${money(cur$, gap)} more than the typical ${typical}.`
    : 'You are among the best paid at this level. A bigger jump usually means moving up a level.'
  const expWhy = (v: string, delta: number | null) =>
    v === 'easy' ? `You could ask for more. A resume like yours supports up to ${money(cur$, fitHigh)}.`
    : v === 'achievable' ? `A fair ask for a resume like yours.${delta !== null && delta > 40 ? ' It is a big jump from today, so in talks point to what the market pays, not your current pay.' : ''}`
    : v === 'stretch' ? `Only the best-paying companies go this high. ${report.overall < 78 ? 'Fixing the gaps in your resume first will help.' : 'Competing offers help you get there.'}`
    : 'This is above what this level pays. To get there, aim one level up or at higher-paying companies.'

  const field = (id: 'cur' | 'exp', title: string, value: string, bad: boolean) => (
    <label className={'sd-field' + (bad ? ' bad' : '')}>
      <span>{title}</span>
      <div>
        <em>{cur$ === 'INR' ? '₹' : '$'}</em>
        <input inputMode="decimal" autoComplete="off" placeholder={cur$ === 'INR' ? 'e.g. 38' : 'e.g. 150'} value={value} aria-invalid={bad} aria-label={`${title} in ${unit}`}
          onChange={(ev) => { (id === 'cur' ? setCur : setExp)(ev.target.value); setDirty(true); setStatus('idle') }} />
      </div>
    </label>
  )

  return (
    <section className="sd-card sd-paycard" aria-labelledby="pay-h">
      <header className="sd-card-h">
        <div>
          <h2 id="pay-h">What the market pays</h2>
          <p className="sd-sub">{cohort.slice(0, 3).join(' · ')}</p>
        </div>
        <span className="sd-chip">{cohort[3] ?? ''}</span>
      </header>

      <div className="sd-lvl-row">
        <div className="sd-seg sd-lvl" role="group" aria-label="Pay for which level">
          {LEVELS.map(([v, short, long]) => (
            <button key={v} type="button" aria-pressed={lvl === v} title={v === startLvl ? `${long}: the level your resume is scored for` : long} onClick={() => setLvl(v)}>{short}{v === startLvl && <i className="sd-you">you</i>}</button>
          ))}
        </div>
      </div>

      {exploring && (
        <p className="sd-notice" role="note">
          <Icon name="info" size={15} />
          <span>
            You are looking ahead at <b>{lvlName}</b> pay. It is what people at that level typically earn, not a range your resume supports today. {lvlName} roles usually ask for {EXPECT[lvl]} in product, and your resume shows {pmYears > 0 ? `about ${pmYears}` : 'none yet'}.
          </span>
        </p>
      )}

      {!isPm && !exploring && (
        <p className="sd-notice" role="note">
          <Icon name="info" size={15} />
          <span>
            Your resume does not show product experience yet, so this is what <b>entry-level PM</b> roles pay. It is not a benchmark for your current job.
          </span>
        </p>
      )}

      <div className="sd-pay-top">
        <small>{fit ? <><i className="sd-key" aria-hidden="true" />Your range</> : `Typical ${lvlName} pay`}</small>
        <div className="sd-big">{fit ? money(cur$, fit.low) : money(cur$, band.p25)} <span>to</span> {fit ? money(cur$, fit.high) : money(cur$, band.p75)}</div>
        <p className="sd-big-note">{fit ? `Where a ${lvlName} resume at this score usually lands. Stronger bullets move you up.` : 'The middle half of what people at this level earn.'}</p>
      </div>

      <PayChart band={band} fit={fit} currency={cur$} current={curN} expected={expN} />

      <div className="sd-yours">
        <div className="sd-yours-h"><b>Your {label}</b><em>in {unit}</em>{!c && !e && <span>See where you stand and if your ask is realistic</span>}</div>
        <div className="sd-pay-inputs">
          {field('cur', 'Current', cur, curBad)}
          {field('exp', 'Expected', exp, expBad)}
        </div>
      </div>
      <div className="sd-save" aria-live="polite">
        {curBad || expBad ? <span className="err">Enter a number between 1 and 10,000.</span>
          : !signedIn ? <span><Icon name="lock" size={13} /> Sign in to save this.</span>
          : status === 'saving' ? <span>Saving…</span>
          : status === 'saved' ? <span className="ok"><Icon name="check" size={13} strokeWidth={3} /> Saved to your account</span>
          : status === 'error' ? <span className="err">Could not save. Check your connection and try again.</span>
          : null}
      </div>
      {otherCur && curN === null && expN === null && <p className="sd-note">You saved pay in {cur$ === 'INR' ? 'dollars' : 'rupees'} before. This report is in {cur$ === 'INR' ? 'rupees' : 'dollars'}, so enter amounts in {unit}.</p>}

      {(c || e) && (
        <ul className="sd-verdicts" aria-label="How your pay compares">
          {c && (() => {
            const tone = entry ? entry.tone : CUR_TONE[c.verdict]
            return (
              <li className="sd-vrow">
                <span className="sd-vk"><i className="sd-dotm cur" />Now<b>{money(cur$, c.amount)}</b></span>
                <span className={`sd-vchip ${tone}`}>{entry ? entry.label : plain(c.verdictLabel)}</span>
                <span className="sd-vd">{vsTypical(c.amount)}</span>
              </li>
            )
          })()}
          {e && (
            <li className="sd-vrow">
              <span className="sd-vk"><i className="sd-dotm exp" />Ask<b>{money(cur$, e.amount)}</b></span>
              <span className={`sd-vchip ${EXP_TONE[e.verdict]}`}>{!isPm && lvl === 'apm' ? ENTRY_ASK[e.verdict] : plain(e.verdictLabel)}</span>
              <span className="sd-vd">{e.deltaVsCurrentPercent !== null && e.deltaVsCurrentPercent !== 0 ? `${Math.abs(e.deltaVsCurrentPercent)}% ${e.deltaVsCurrentPercent > 0 ? 'raise' : 'pay cut'}` : vsTypical(e.amount)}</span>
            </li>
          )}
        </ul>
      )}

      {(c || e) && (
        <button type="button" className="sd-link" aria-expanded={why} onClick={() => setWhy((w) => !w)}>
          {why ? 'Hide the detail' : 'What does this mean?'} <Icon name="chevd" size={14} style={{ transform: why ? 'rotate(180deg)' : 'none' }} />
        </button>
      )}
      {why && (c || e) && (
        <div className="sd-why">
          <p>Typical pay is what the middle {lvlName} at this kind of company earns: {typical}. Half earn more, half earn less. These are estimates from our pay data, not a rating of you.</p>
          {c && <p><b>Now:</b> {entry ? `${entry.label}. ${entry.hint ? entry.hint + '.' : ''}` : curWhy(c.verdict, c.gapVsMedian)} {people(c.percentileInBand)}</p>}
          {e && <p><b>Ask:</b> {expWhy(e.verdict, e.deltaVsCurrentPercent)} {people(e.percentileInBand)}</p>}
        </div>
      )}

      <details className="sd-how">
        <summary>How we estimate this</summary>
        <p>{comp.methodologyNote}</p>
        <p>{comp.baseVsTotalNote}</p>
        <p>{comp.trackPremiumNote}</p>
      </details>
    </section>
  )
}
