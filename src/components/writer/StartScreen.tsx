import { useState } from 'react'
import { Icon } from '../Icon'
import { recommendedFor, TemplateGallery } from './TemplateGallery'

export type StartKind = 'blank' | 'profile' | 'sample'

/** The first thing someone sees in the Writer, and what File > New resume opens: pick a template, then how to begin. */
export function StartScreen({ stage, profileName, onCreate, onCancel }: { stage: string; profileName: string | null; onCreate: (template: string, kind: StartKind) => void; onCancel?: () => void }) {
  const rec = recommendedFor(stage)
  const [tpl, setTpl] = useState(rec[0])
  const [kind, setKind] = useState<StartKind>(profileName ? 'profile' : 'blank')
  const options: { id: StartKind; label: string; hint: string }[] = [
    { id: 'blank', label: 'Blank', hint: 'Start from an empty page' },
    ...(profileName ? [{ id: 'profile' as const, label: 'From my profile', hint: `Use ${profileName}` }] : []),
    { id: 'sample', label: 'Sample', hint: 'See a finished example' },
  ]
  return (
    <div className="page start">
      <div className="start-head">
        <div>
          <h1>Start a resume</h1>
          <p>Pick a template. Every one is single column and built for applicant tracking systems, and you can switch any time.</p>
        </div>
        {onCancel && <button className="btn ghost" onClick={onCancel}>Cancel</button>}
      </div>
      <TemplateGallery selected={tpl} onSelect={setTpl} recommended={rec} />
      <div className="start-bar">
        <div className="start-from" role="radiogroup" aria-label="Start with">
          <span className="start-lbl">Start with</span>
          <div className="seg">
            {options.map((o) => <button key={o.id} role="radio" aria-checked={kind === o.id} aria-pressed={kind === o.id} title={o.hint} onClick={() => setKind(o.id)}>{o.label}</button>)}
          </div>
        </div>
        <button className="btn lg" onClick={() => onCreate(tpl, kind)} data-testid="create-resume"><Icon name="plus" size={18} /> Create resume</button>
      </div>
    </div>
  )
}
