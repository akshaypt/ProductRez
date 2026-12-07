import { TEMPLATES } from '@latex'
import { Icon } from '../Icon'

/** Cards for every template, drawn from the real PDF of each (public/templates/<id>.png). */
export function TemplateGallery({ selected, onSelect, recommended = [], compact = false }: { selected: string; onSelect: (id: string) => void; recommended?: string[]; compact?: boolean }) {
  return (
    <div className={`tg ${compact ? 'tg-compact' : ''}`} role="radiogroup" aria-label="Resume template">
      {ordered(recommended).map((t) => (
        <button key={t.id} type="button" role="radio" aria-checked={selected === t.id} className={`tg-card ${selected === t.id ? 'on' : ''}`} onClick={() => onSelect(t.id)}>
          {selected === t.id && <span className="tg-tick" aria-hidden="true"><Icon name="check" size={14} strokeWidth={2.6} /></span>}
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

/** One recommended template for everyone: it is listed first and picked by default. */
export const RECOMMENDED = 'signature'
export const recommendedFor = (_stage?: string): string[] => [RECOMMENDED]
/** Templates with the recommended one first, the rest in their usual order. */
export const ordered = (recommended: string[] = []) => [...TEMPLATES.filter((t) => recommended.includes(t.id)), ...TEMPLATES.filter((t) => !recommended.includes(t.id))]
