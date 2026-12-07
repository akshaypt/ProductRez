import '../styles/pro.css'

// The mark a paying member carries: a small warm-gold pill with a crown, the same everywhere Pro is shown.
// Decorative only where the text beside it already says the plan; otherwise it reads "Pro" to screen readers.
export function ProBadge({ size = 'sm', className = '' }: { size?: 'sm' | 'md'; className?: string }) {
  return (
    <span className={`pro-badge ${size} ${className}`} role="img" aria-label="Pro">
      <svg viewBox="0 0 16 16" aria-hidden="true" focusable="false">
        <path d="M2.2 5.1 5.4 7.6 7.6 3.2a.45.45 0 0 1 .8 0l2.2 4.4 3.2-2.5a.45.45 0 0 1 .72.45l-1.3 6.15a.9.9 0 0 1-.88.7H3.66a.9.9 0 0 1-.88-.7L1.48 5.55a.45.45 0 0 1 .72-.45Z" />
        <circle cx="8" cy="2.1" r="1.1" />
      </svg>
      <span aria-hidden="true">PRO</span>
    </span>
  )
}
