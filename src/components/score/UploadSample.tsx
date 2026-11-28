const DIMS: Array<[string, number]> = [['Impact', 74], ['Ownership', 88], ['Product craft', 81], ['Clarity', 90], ['ATS safety', 96]]

/** A labelled sample of the report, shown beside the upload form so the person can see what they get back. The numbers are illustrative. */
export function UploadSample() {
  return (
    <aside className="up-sample" aria-label="Sample report">
      <div className="up-sample-top"><strong>What you get back</strong><span className="up-tag">Sample</span></div>
      <div className="up-score">
        <div className="up-ring" style={{ ['--p' as string]: 82 }}><div>82</div></div>
        <div><strong>Strong, with two blockers</strong><small>An overall score, then exactly which bullets to change and why.</small></div>
      </div>
      <div className="up-dims">
        {DIMS.map(([n, v]) => (
          <div className="up-dim" key={n}><span>{n}</span><div className="up-bar"><i style={{ width: `${v}%` }} /></div><b>{v}</b></div>
        ))}
      </div>
      <div className="up-sec">
        <h3>Pay for your level</h3>
        <div className="up-pay"><span className="up-band" /><span className="up-you" /></div>
        <div className="up-pay-l"><span>Lower</span><span>Typical range for your level</span><span>Higher</span></div>
      </div>
      <div className="up-sec">
        <h3>Top fixes</h3>
        <ol className="up-fixes">
          <li><span>1</span>Payments launch bullet has no result. Add the outcome.</li>
          <li><span>2</span>Summary does not say your PM focus.</li>
          <li><span>3</span>Two roles list more than five bullets.</li>
        </ol>
      </div>
      <p className="up-foot">Sample numbers, for illustration.</p>
    </aside>
  )
}
