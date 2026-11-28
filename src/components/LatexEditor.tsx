import { useEffect, useRef } from 'react'
import { EditorState } from '@codemirror/state'
import { EditorView, drawSelection, highlightActiveLine, keymap, lineNumbers } from '@codemirror/view'
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands'
import { HighlightStyle, StreamLanguage, bracketMatching, syntaxHighlighting } from '@codemirror/language'
import { stex } from '@codemirror/legacy-modes/mode/stex'
import { setDiagnostics } from '@codemirror/lint'
import { tags as t } from '@lezer/highlight'
import type { CompileError } from '../lib/types'

const theme = EditorView.theme({
  '&': { height: '100%', fontSize: '13px', backgroundColor: 'var(--surface)', color: 'var(--text)' },
  '.cm-scroller': { fontFamily: 'var(--font-mono, ui-monospace, SFMono-Regular, Menlo, monospace)', lineHeight: '1.55', overflow: 'auto' },
  '.cm-content': { padding: '10px 0', caretColor: 'var(--text)' },
  '.cm-gutters': { backgroundColor: 'var(--surface)', color: 'var(--text-3)', border: 'none', paddingLeft: '4px' },
  '.cm-activeLine': { backgroundColor: 'color-mix(in srgb, var(--text) 5%, transparent)' },
  '.cm-activeLineGutter': { backgroundColor: 'transparent', color: 'var(--text-2)' },
  '.cm-selectionBackground, &.cm-focused .cm-selectionBackground': { backgroundColor: 'color-mix(in srgb, var(--text) 22%, transparent) !important' },
  '&.cm-focused': { outline: 'none' },
  '.cm-lintRange-error': { backgroundImage: 'none', textDecoration: 'underline wavy var(--red)', textUnderlineOffset: '3px' },
  '.cm-diagnostic-error': { borderLeft: '3px solid var(--red)' },
})

const highlight = HighlightStyle.define([
  { tag: t.keyword, color: 'var(--info)' }, // \commands
  { tag: t.comment, color: 'var(--text-3)', fontStyle: 'italic' },
  { tag: t.atom, color: 'var(--amber)' },
  { tag: t.bracket, color: 'var(--text-2)' },
  { tag: t.tagName, color: 'var(--green)' }, // environment names
  { tag: t.string, color: 'var(--amber)' },
  { tag: t.number, color: 'var(--amber)' },
  { tag: t.meta, color: 'var(--text-2)' },
])

/** Source editor for the resume's LaTeX. Highlighting, line numbers, undo, and red underlines at compile errors. */
export default function LatexEditor({ value, onChange, errors, jumpTo }: { value: string; onChange: (v: string) => void; errors: CompileError[]; jumpTo: { line: number; n: number } | null }) {
  const host = useRef<HTMLDivElement>(null)
  const view = useRef<EditorView | null>(null)
  const onChangeRef = useRef(onChange)
  onChangeRef.current = onChange

  useEffect(() => {
    if (!host.current) return
    const v = new EditorView({
      parent: host.current,
      state: EditorState.create({
        doc: value,
        extensions: [
          lineNumbers(),
          history(),
          drawSelection(),
          highlightActiveLine(),
          bracketMatching(),
          EditorView.lineWrapping,
          StreamLanguage.define(stex),
          syntaxHighlighting(highlight),
          keymap.of([...defaultKeymap, ...historyKeymap, indentWithTab]),
          theme,
          EditorView.contentAttributes.of({ 'aria-label': 'LaTeX source', spellcheck: 'false', autocorrect: 'off', autocapitalize: 'off' }),
          EditorView.updateListener.of((u) => { if (u.docChanged) onChangeRef.current(u.state.doc.toString()) }),
        ],
      }),
    })
    view.current = v
    return () => { v.destroy(); view.current = null }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Replace the document only when it was changed from outside (for example "Use the form version").
  useEffect(() => {
    const v = view.current
    if (v && v.state.doc.toString() !== value) v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: value } })
  }, [value])

  useEffect(() => {
    const v = view.current
    if (!v) return
    const doc = v.state.doc
    const diags = errors
      .filter((e) => e.line && e.line >= 1 && e.line <= doc.lines)
      .map((e) => { const l = doc.line(e.line!); return { from: l.from, to: Math.max(l.to, l.from + 1), severity: 'error' as const, message: e.message } })
    v.dispatch(setDiagnostics(v.state, diags))
  }, [errors])

  useEffect(() => {
    const v = view.current
    if (!v || !jumpTo || jumpTo.line < 1 || jumpTo.line > v.state.doc.lines) return
    const l = v.state.doc.line(jumpTo.line)
    v.dispatch({ selection: { anchor: l.from }, effects: EditorView.scrollIntoView(l.from, { y: 'center' }) })
    v.focus()
  }, [jumpTo])

  return <div ref={host} className="latex-editor" />
}
