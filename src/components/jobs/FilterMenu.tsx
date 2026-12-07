import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Icon } from '../Icon'

export interface MenuOption { v: string; label: string; count?: number }

/**
 * A filter pill. Empty: the filter's name and a chevron. Set: filled, showing its value, with an x that clears it.
 * Clicking opens a list of options with role counts; on a phone the list is a bottom sheet.
 */
export function FilterMenu({ id, name, value, options, anyLabel, open, onOpen, onPick, fromResume, note, sort }: {
  id: string
  name: string
  value: string
  options: MenuOption[]
  anyLabel?: string
  open: boolean
  onOpen: (id: string | null) => void
  onPick: (v: string) => void
  fromResume?: boolean
  note?: string
  sort?: boolean
}) {
  const btn = useRef<HTMLButtonElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const set = !sort && value !== 'all'
  const current = options.find((o) => o.v === value)
  // The menu is drawn at the page root: the pill row scrolls sideways on a phone and would clip it.
  // Desktop: a dropdown under the pill. Phone: a bottom sheet.
  const [pos, setPos] = useState<{ top: number; left?: number; right?: number; sheet: boolean } | null>(null)
  useLayoutEffect(() => {
    if (!open || !btn.current) { setPos(null); return }
    const r = btn.current.getBoundingClientRect()
    const sheet = window.matchMedia('(max-width: 640px)').matches
    setPos(sort ? { top: r.bottom + 8, right: Math.max(8, window.innerWidth - r.right), sheet } : { top: r.bottom + 8, left: Math.min(r.left, window.innerWidth - 252), sheet })
  }, [open])

  useEffect(() => {
    if (!open) return
    const first = list.current?.querySelector<HTMLButtonElement>('[aria-checked="true"]') ?? list.current?.querySelector<HTMLButtonElement>('button')
    first?.focus()
    const away = (e: PointerEvent) => { if (!list.current?.contains(e.target as Node) && !btn.current?.contains(e.target as Node)) onOpen(null) }
    const close = () => { if (!window.matchMedia('(max-width: 640px)').matches) onOpen(null) }
    document.addEventListener('pointerdown', away)
    window.addEventListener('scroll', close, true)
    window.addEventListener('resize', close)
    return () => { document.removeEventListener('pointerdown', away); window.removeEventListener('scroll', close, true); window.removeEventListener('resize', close) }
  }, [open, pos])

  const keys = (e: React.KeyboardEvent) => {
    const items = [...(list.current?.querySelectorAll<HTMLButtonElement>('button[role=menuitemradio]') ?? [])]
    const at = items.indexOf(document.activeElement as HTMLButtonElement)
    if (e.key === 'Escape') { e.preventDefault(); onOpen(null); btn.current?.focus() }
    else if (e.key === 'ArrowDown') { e.preventDefault(); items[(at + 1) % items.length]?.focus() }
    else if (e.key === 'ArrowUp') { e.preventDefault(); items[(at - 1 + items.length) % items.length]?.focus() }
    else if (e.key === 'Home') { e.preventDefault(); items[0]?.focus() }
    else if (e.key === 'End') { e.preventDefault(); items[items.length - 1]?.focus() }
    else if (e.key === 'Tab') onOpen(null)
  }
  const pick = (v: string) => { onPick(v); onOpen(null); btn.current?.focus() }
  const all: MenuOption[] = anyLabel ? [{ v: 'all', label: anyLabel }, ...options] : options

  return (
    <div className={`fm ${sort ? 'fm-sort' : ''}`}>
      <button ref={btn} type="button" className={`pill ${set ? 'on' : ''}`} aria-haspopup="menu" aria-expanded={open} onClick={() => onOpen(open ? null : id)}
        aria-label={set ? `${name}: ${current?.label ?? value}${fromResume ? ', set from your resume' : ''}. Change` : sort ? `Sort: ${current?.label}` : `${name} filter`}>
        {set && fromResume && <Icon name="sparkle" size={12} />}
        <span>{sort ? `Sort: ${current?.label ?? ''}` : set ? current?.label ?? value : name}</span>
        {!set && <Icon name="chevd" size={13} />}
      </button>
      {set && <button type="button" className="pill-x" aria-label={`Clear ${name.toLowerCase()} filter`} onClick={() => onPick('all')}><Icon name="x" size={11} /></button>}
      {open && pos && createPortal(<>
        {pos.sheet && <div className="fm-back" aria-hidden="true" />}
        <div className={`fm-pop ${pos.sheet ? 'sheet' : ''}`} ref={list} role="menu" aria-label={name} onKeyDown={keys} style={pos.sheet ? undefined : { top: pos.top, left: pos.left, right: pos.right }}>
          <div className="fm-grab" aria-hidden="true" />
          <div className="fm-h">{note ?? name}</div>
          {all.map((o) => (
            <button key={o.v} type="button" role="menuitemradio" aria-checked={o.v === value} onClick={() => pick(o.v)} disabled={o.count === 0 && o.v !== value}>
              <span>{o.label}</span>
              {o.v === value ? <Icon name="check" size={14} /> : o.count != null ? <i>{o.count}</i> : null}
            </button>
          ))}
        </div>
      </>, document.body)}
    </div>
  )
}
