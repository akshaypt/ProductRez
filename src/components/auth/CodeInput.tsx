import { useEffect, useRef } from 'react'
import '../../styles/auth.css'

/**
 * Six digit boxes backed by one real input, so typing, pasting a whole code and the phone keyboard's "from email" suggestion all work.
 */
export function CodeInput({ value, onChange, length = 6, disabled, invalid, shake, autoFocus, label = 'Sign-in code' }: {
  value: string; onChange: (v: string) => void; length?: number; disabled?: boolean; invalid?: boolean; shake?: number; autoFocus?: boolean; label?: string
}) {
  const ref = useRef<HTMLInputElement>(null)
  useEffect(() => { if (autoFocus) setTimeout(() => ref.current?.focus(), 80) }, [autoFocus])
  // after a wrong code the boxes clear: put the cursor back
  useEffect(() => { if (value === '' && !disabled) ref.current?.focus() }, [value, disabled])
  return (
    <div className={`otp6 ${invalid ? 'bad' : ''} ${disabled ? 'busy' : ''}`} key={shake} data-shake={shake ? 'y' : undefined} onClick={() => ref.current?.focus()}>
      {Array.from({ length }, (_, i) => (
        <span key={i} className={`otp6-box ${i === value.length ? 'on' : ''} ${value[i] ? 'full' : ''}`} aria-hidden="true">{value[i] ?? ''}</span>
      ))}
      <input
        ref={ref}
        className="otp6-in"
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern="[0-9]*"
        maxLength={length}
        value={value}
        disabled={disabled}
        aria-label={`${label}, ${length} digits`}
        aria-invalid={invalid || undefined}
        onChange={(e) => onChange(e.target.value)}
        onPaste={(e) => { e.preventDefault(); onChange(e.clipboardData.getData('text')) }}
        onSelect={(e) => { const t = e.currentTarget; if (t.selectionStart !== value.length) t.setSelectionRange(value.length, value.length) }}
      />
    </div>
  )
}
