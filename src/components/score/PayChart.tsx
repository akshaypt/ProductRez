import { money, posOf, scaleFor, type Band, type Cur } from '../../lib/pay'

interface Props {
  band: Band
  /** The range this resume supports at the level shown. Null when the level is only being explored, where no such claim is made. */
  fit: { low: number; high: number } | null
  currency: Cur
  current: number | null
  expected: number | null
}

/**
 * The market pay range for the person's level, focus and company type as a horizontal ruler.
 * The range their resume supports is the green stretch on the bar; today's pay and the ask are dots in the same colours as the rows below,
 * which carry the amounts, so the bar never needs labels that could collide. The range stretches (within limits) so a dot stays on it.
 * Everything is positioned by percentage, so it scales from a phone to a wide screen.
 */
export function PayChart({ band, fit, currency, current, expected }: Props) {
  const s = scaleFor(band, [current, expected].filter((v): v is number => v !== null))
  const at = (v: number) => posOf(v, s)
  const pc = current === null ? null : at(current)
  const pe = expected === null ? null : at(expected)
  const aria = [`Market range ${money(currency, band.min)} to ${money(currency, band.max)}, typical ${money(currency, band.median)}.`, fit ? `Your resume supports ${money(currency, fit.low)} to ${money(currency, fit.high)}.` : '', current !== null ? `You now: ${money(currency, current)}.` : '', expected !== null ? `You want: ${money(currency, expected)}.` : ''].filter(Boolean).join(' ')

  // Two dots on (nearly) the same spot are nudged apart so both can be seen, always toward the inside of the chart so neither is cut off at an edge.
  const nudge = (own: number | null, other: number | null, which: 'cur' | 'exp') => {
    if (own === null || other === null || Math.abs(own - other) >= 4) return 0
    const mid = (own + other) / 2
    if (mid > 85) return which === 'cur' ? -15 : 0
    if (mid < 15) return which === 'exp' ? 15 : 0
    return which === 'cur' ? -8 : 8
  }

  return (
    <div className="sd-pay" role="img" aria-label={aria}>
      <div className="sd-pay-track">
        {/* One continuous bar from the bottom to the top of the market band; the middle half (where most people sit) is a shade darker. */}
        <div className="sd-segs">
          <i className="sd-seg-band" style={{ left: `${at(band.min)}%`, width: `${at(band.max) - at(band.min)}%` }} />
          <i className="sd-seg-core" style={{ left: `${at(band.p25)}%`, width: `${at(band.p75) - at(band.p25)}%` }} />
        </div>
        {fit && <i className="sd-fit" style={{ left: `${at(fit.low)}%`, width: `${Math.max(2, at(fit.high) - at(fit.low))}%` }} />}
        <i className="sd-median" style={{ left: `${at(band.median)}%` }} />
        {pc !== null && <i className="sd-dot cur" title={`Now ${money(currency, current!)}`} style={{ left: `calc(${pc}% + ${nudge(pc, pe, 'cur')}px)` }} />}
        {pe !== null && <i className="sd-dot exp" title={`Ask ${money(currency, expected!)}`} style={{ left: `calc(${pe}% + ${nudge(pe, pc, 'exp')}px)` }} />}
      </div>

      <div className="sd-pay-axis">
        <span style={{ left: `${at(band.min)}%` }} className="start">{money(currency, band.min)}<small>low</small></span>
        <span style={{ left: `${at(band.median)}%` }} className="mid">{money(currency, band.median)}<small>typical</small></span>
        <span style={{ left: `${at(band.max)}%` }} className="end">{money(currency, band.max)}<small>high</small></span>
      </div>

    </div>
  )
}
