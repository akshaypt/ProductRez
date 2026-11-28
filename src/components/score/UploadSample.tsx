import type { LatestScan } from '../../lib/types'
import { shortDim } from './charts'

const SAMPLE: Array<[string, number]> = [['Impact', 74], ['Ownership', 88], ['Product craft', 81], ['Clarity', 90], ['ATS safety', 96]]

function Dims({ rows }: { rows: Array<[string, number]> }) {
  return (
    <div className="up-dims">
      {rows.map(([n, v]) => (
        <div className="up-dim" key={n}><span>{n}</span><div className="up-bar"><i style={{ width: `${v}%` }} /></div><b>{v}</b></div>
      ))}
    </div>
  )
}

/** Beside the upload form. First-time visitors see a labelled sample of the report. Someone with a saved resume sees their own current score instead. */
export function UploadSample({ saved }: { saved?: LatestScan | null }) {
  if (saved) {
    const r = saved.report
    const rows = r.dimensions.map((d): [string, number] => [shortDim(d.id, d.label), Math.round(d.score)])
    return (
      <aside className="up-sample" aria-label="Your current score">
        <div className="up-sample-top"><strong>Your current score</strong><span className="up-tag">Saved</span></div>
        <div className="up-score">
          <div className="up-ring" style={{ ['--p' as string]: r.overall }}><div>{Math.round(r.overall)}</div></div>
          <div><strong>{saved.fileName}</strong><small>Uploading a new resume replaces this score. Your pay figures stay.</small></div>
        </div>
        <Dims rows={rows} />
      </aside>
    )
  }
  return (
    <aside className="up-sample" aria-label="Sample report">
      <div className="up-sample-top"><strong>What you get back</strong><span className="up-tag">Sample</span></div>
      <div className="up-score">
        <div className="up-ring" style={{ ['--p' as string]: 82 }}><div>82</div></div>
        <div><strong>Strong, with two blockers</strong><small>An overall score, then exactly which bullets to change and why.</small></div>
      </div>
      <Dims rows={SAMPLE} />
      <div className="up-sec">
        <h3>Top fixes</h3>
        <ol className="up-fixes">
          <li><span>1</span>Payments launch bullet has no result. Add the outcome.</li>
          <li><span>2</span>Summary does not say your PM focus.</li>
          <li><span>3</span>Two roles list more than five bullets.</li>
        </ol>
      </div>
      <p className="up-foot">Sample numbers, for illustration. You also get a pay range for your level.</p>
    </aside>
  )
}
