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
  ]
  return (
    <div className="page start">
      <div className="start-head">
        {onCancel && <button type="button" className="mbar-icon start-x" onClick={onCancel} aria-label="Cancel"><Icon name="x" size={22} /></button>}
        <div>
          <h1>{onCancel ? 'New resume' : 'Start a resume'}</h1>
          <p>Pick a template. All are single column and read cleanly by applicant tracking systems. You can switch any time.</p>
        </div>
        {onCancel && <button className="btn ghost start-cancel" onClick={onCancel}>Cancel</button>}
      </div>
      <TemplateGallery selected={tpl} onSelect={setTpl} recommended={rec} />
      <div className="start-bar">
        {/* A choice only when there is one: with no saved profile, every new resume starts blank */}
        {options.length > 1 && (
          <div className="start-from" role="radiogroup" aria-label="Start with">
            <span className="start-lbl">Start with</span>
            <div className="seg">
              {options.map((o) => <button key={o.id} role="radio" aria-checked={kind === o.id} title={o.hint} onClick={() => setKind(o.id)}>{kind === o.id && <Icon name="check" size={14} strokeWidth={2.6} className="seg-tick" />}{o.label}</button>)}
            </div>
          </div>
        )}
        {/* A template is always picked (the recommended one to begin with, shown with a tick), so Create never starts without one */}
        <button className="btn lg" onClick={() => onCreate(tpl, kind)} data-testid="create-resume"><Icon name="plus" size={18} /> Create resume</button>
      </div>
    </div>
  )
}
