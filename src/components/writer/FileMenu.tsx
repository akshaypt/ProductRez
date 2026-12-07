import { useEffect, useRef, useState } from 'react'
import { Icon } from '../Icon'
import { templateById } from '@latex'
import { displayTitle, timeAgo } from '../../lib/resumeTitle'
import type { StoredResume } from '../../lib/types'

/** A Google-Docs-style File menu: New, Make a copy, Rename, Open recent, Delete. */
export function FileMenu({ list, cur, onNew, onTemplate, onCopy, onRename, onOpen, onDelete, compact }: { list: StoredResume[]; cur: StoredResume; compact?: boolean; onNew: () => void; onTemplate: () => void; onCopy: () => void; onRename: () => void; onOpen: (id: string) => void; onDelete: () => void }) {
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const down = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false) }
    const key = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('mousedown', down)
    window.addEventListener('keydown', key)
    return () => { document.removeEventListener('mousedown', down); window.removeEventListener('keydown', key) }
  }, [open])
  const run = (fn: () => void) => () => { setOpen(false); fn() }
  const recent = [...list].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, 6)
  return (
    <div className={`filemenu ${compact ? 'compact' : ''}`} ref={box}>
      {compact
        ? <button className="mbar-icon" onClick={() => setOpen((o) => !o)} aria-haspopup="menu" aria-expanded={open} aria-label="File menu" data-testid="file-menu"><Icon name="more" size={22} strokeWidth={3} /></button>
        : <button className="btn sm ghost" onClick={() => setOpen((o) => !o)} aria-haspopup="menu" aria-expanded={open} data-testid="file-menu">File <Icon name="chevd" size={13} /></button>}
      {open && (
        <div className="card pop filemenu-pop" role="menu">
          <button role="menuitem" onClick={run(onNew)}><Icon name="plus" size={15} /> New resume</button>
          <button role="menuitem" onClick={run(onTemplate)}><Icon name="layout" size={15} /> Change template</button>
          <button role="menuitem" onClick={run(onCopy)}><Icon name="copy" size={15} /> Make a copy</button>
          <button role="menuitem" onClick={run(onRename)}><Icon name="edit" size={15} /> Rename</button>
          {recent.length > 0 && (
            <>
              <div className="fm-sep" role="separator" />
              <div className="fm-label">Open recent</div>
              {recent.map((r) => (
                <button key={r.id} role="menuitem" className={r.id === cur.id ? 'on' : ''} onClick={run(() => onOpen(r.id))}>
                  <span className="fm-name">{displayTitle(r)}</span>
                  <span className="fm-sub">{templateById(r.template).name} · {timeAgo(r.updatedAt)}</span>
                </button>
              ))}
            </>
          )}
          <div className="fm-sep" role="separator" />
          <button role="menuitem" className="danger" onClick={run(onDelete)}><Icon name="trash" size={15} /> Delete</button>
        </div>
      )}
    </div>
  )
}
