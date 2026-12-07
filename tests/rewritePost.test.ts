import { describe, expect, it } from 'vitest'
import { bracketBlanks, cleanBullet, dropFillerTime, guardNumbers } from '../supabase/functions/_shared/rewritePost'

describe('rewrite clean-up', () => {
  it('brackets bare blanks so they are highlighted and block compiling', () => {
    expect(bracketBlanks('growing ARR to $X and churn by X%')).toBe('growing ARR to [$X] and churn by [X%]')
    expect(bracketBlanks('from [X%] to [Y%]')).toBe('from [X%] to [Y%]')
    expect(bracketBlanks('ROI on BOX%')).toBe('ROI on BOX%')
  })
  it('drops a timeframe the original never had', () => {
    const o = 'Built KYC automation, cut manual verification by 40-50%'
    expect(dropFillerTime('Built KYC automation that cut manual verification effort by 40–50% within [N] months of launch', o)).toBe('Built KYC automation that cut manual verification effort by 40–50%')
    expect(dropFillerTime('lifting accuracy from [X%] to [Y%], within [N months]', 'improved forecast accuracy')).toBe('lifting accuracy from [X%] to [Y%]')
  })
  it('drops a timeframe blank left by an earlier rewrite', () => {
    const o = 'Launched crop yield estimation, improving forecast accuracy from [X%] to [Y%] within [N] months of launch'
    expect(dropFillerTime(o, o)).toBe('Launched crop yield estimation, improving forecast accuracy from [X%] to [Y%]')
  })
  it('keeps blanks that are not timeframes', () => {
    expect(dropFillerTime('Launched the app in [N] markets', 'launched the app')).toBe('Launched the app in [N] markets')
  })
  it('keeps a timeframe the original had', () => {
    const out = 'Grew signups [X%] within [N] weeks of launch'
    expect(dropFillerTime(out, 'grew signups in the first weeks')).toBe(out)
  })
  it('keeps real numbers, names and ranges; blanks invented ones', () => {
    expect(guardNumbers('Cut effort 40–50% across 3 B2B teams in Q2', 'cut effort 40-50%, 3 teams, Q2')).toBe('Cut effort 40–50% across 3 B2B teams in Q2')
    expect(guardNumbers('Lifted conversion 25%', 'lifted conversion')).toBe('Lifted conversion [X%]')
  })
  it('the full clean-up fixes the reported outputs', () => {
    expect(cleanBullet('Led 0→1 development of a SaaS platform, growing ARR to $X within [N] months of launch.', 'Led 0 to 1 development of a SaaS platform'))
      .toBe('Led 0→1 development of a SaaS platform, growing ARR to [$X]')
  })
})
