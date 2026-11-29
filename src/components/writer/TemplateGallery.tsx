import { TEMPLATES } from '@latex'

/** Cards for every template, drawn from the real PDF of each (public/templates/<id>.png). */
export function TemplateGallery({ selected, onSelect, recommended = [], compact = false }: { selected: string; onSelect: (id: string) => void; recommended?: string[]; compact?: boolean }) {
  return (
    <div className={`tg ${compact ? 'tg-compact' : ''}`} role="radiogroup" aria-label="Resume template">
      {TEMPLATES.map((t) => (
        <button key={t.id} type="button" role="radio" aria-checked={selected === t.id} className={`tg-card ${selected === t.id ? 'on' : ''}`} onClick={() => onSelect(t.id)}>
          <span className="tg-doc"><img src={`/templates/${t.id}.png`} alt={`${t.name} template`} loading="lazy" draggable={false} /></span>
          <span className="tg-meta">
            <b>{t.name}</b>
            {recommended.includes(t.id) && <i className="tg-rec">Recommended</i>}
            <span>{t.tagline}</span>
          </span>
        </button>
      ))}
    </div>
  )
}

export const recommendedFor = (stage: string): string[] => (stage === 'apm' ? ['launchpad', 'ledger'] : stage === 'senior' || stage === 'lead' ? ['northstar', 'sprint', 'ledger'] : ['roadmap', 'ledger'])
