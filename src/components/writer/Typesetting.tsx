import '../../styles/typeset.css'

// A resume being typeset: a scan line sweeps down the page and the page builds behind it, then it runs again.
// Before the first PDF exists, each line of a resume-shaped layout types itself in as the beam passes. While a newer version
// compiles, the last PDF itself is the page: ghosted below the beam, crisp above it. Pure CSS; each line's start is tied to its height on the
// page, so the lines appear exactly as the beam reaches them.
type Kind = 'name' | 'sub' | 'meta' | 'head' | 'rule' | 'org' | 'text'
const LINES: [top: number, width: number, kind: Kind][] = [
  [7, 40, 'name'], [11.6, 32, 'sub'], [13.9, 58, 'meta'],
  [18.2, 13, 'head'], [20, 84, 'rule'], [21.8, 82, 'text'], [23.6, 61, 'text'],
  [27.8, 17, 'head'], [29.6, 84, 'rule'], [31.4, 24, 'org'], [33.8, 80, 'text'], [35.6, 74, 'text'], [37.4, 79, 'text'], [39.2, 52, 'text'],
  [42.4, 21, 'org'], [44.8, 77, 'text'], [46.6, 69, 'text'],
  [50, 26, 'org'], [52.4, 80, 'text'], [54.2, 64, 'text'],
  [59, 14, 'head'], [60.8, 84, 'rule'], [62.6, 73, 'text'],
  [67, 15, 'head'], [68.8, 84, 'rule'], [70.6, 42, 'org'], [72.6, 31, 'text'],
  [77, 10, 'head'], [78.8, 84, 'rule'], [80.6, 79, 'text'], [82.4, 57, 'text'],
]

export function Typesetting({ over = false }: { over?: boolean }) {
  // Over the last PDF: the real page is the animation. Below the beam it is a soft ghost; the beam brings it back line by line.
  if (over) return <div className="ts ts-over" aria-hidden="true"><span className="ts-wash" /><span className="ts-beam" /></div>
  return (
    <div className="ts ts-blank" aria-hidden="true">
      <div className="ts-page">
        {LINES.map(([top, width, kind], i) => (
          <i key={i} className={`ts-l ts-${kind}`} style={{ top: `${top}%`, width: `${width}%`, ['--y' as string]: top / 100 }} />
        ))}
        <span className="ts-beam" />
      </div>
    </div>
  )
}
