import '../styles/loader.css'

type Size = 'xs' | 'sm' | 'md' | 'lg' | 'xl'

/**
 * The one spinner used everywhere: a comet that orbits a faint track, brand orange by default.
 * tone="current" takes the text colour, for buttons and coloured surfaces.
 * Decorative: say what is happening in the text beside it (or pass `label` when there is no text).
 */
export function Loader({ size = 'sm', tone = 'brand', label, className = '' }: { size?: Size; tone?: 'brand' | 'current'; label?: string; className?: string }) {
  return (
    <span className={`ld ld-${size} ld-${tone} ${className}`} {...(label ? { role: 'status', 'aria-label': label } : { 'aria-hidden': true })}>
      <i />
    </span>
  )
}

/**
 * Full-area loading state for pages and route changes: the logo badge, its orange wedge pushing forward,
 * with the comet orbiting it. It stays invisible for the first 250 ms, so fast loads show nothing at all,
 * and only mentions the wait if it runs past a few seconds.
 */
export function PageLoader({ label = 'Loading', compact = false, full = false }: { label?: string; compact?: boolean; full?: boolean }) {
  return (
    <div className={`pl ${compact ? 'pl-compact' : ''} ${full ? 'pl-full' : ''}`} role="status" aria-live="polite">
      <div className="pl-mark">
        <span className="pl-glow" aria-hidden="true" />
        <Loader size="xl" className="pl-orbit" />
        <svg className="pl-badge" viewBox="0 0 128 128" aria-hidden="true" focusable="false">
          <defs>
            <linearGradient id="pl-o" x1="0" y1="0" x2="128" y2="128" gradientUnits="userSpaceOnUse"><stop offset="0%" stopColor="#18181b" /><stop offset="100%" stopColor="#09090b" /></linearGradient>
            <linearGradient id="pl-a" x1="56" y1="70" x2="96" y2="104" gradientUnits="userSpaceOnUse"><stop offset="0%" stopColor="#FF9233" /><stop offset="100%" stopColor="#E26D0B" /></linearGradient>
          </defs>
          <rect width="128" height="128" rx="34" fill="url(#pl-o)" />
          <rect x="1" y="1" width="126" height="126" rx="33" fill="none" stroke="#27272a" strokeWidth="2" />
          <path fillRule="evenodd" clipRule="evenodd" fill="#fff" d="M32 32C32 28.6863 34.6863 26 38 26H71C83.7025 26 94 36.2975 94 49C94 61.7025 83.7025 72 71 72H50V96C50 99.3137 47.3137 102 44 102H38C34.6863 102 32 99.3137 32 96V32ZM50 40H70C74.9706 40 79 44.0294 79 49C79 53.9706 74.9706 58 70 58H50V40Z" />
          <path className="pl-wedge" fill="url(#pl-a)" d="M57.5 76C56.3 76 55.6 77.3 56.3 78.3L72.6 100.3C73.3 101.4 74.6 102 75.9 102H92.8C94.9 102 96.1 99.6 94.9 97.9L78.4 77.5C77.6 76.5 76.5 76 75.2 76H57.5Z" />
        </svg>
      </div>
      <span className="pl-sr">{label}</span>
      <p className="pl-late" aria-hidden="true">Still loading…</p>
    </div>
  )
}
