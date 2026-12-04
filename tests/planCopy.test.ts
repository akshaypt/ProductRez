import { describe, expect, it } from 'vitest'
import { TEMPLATES } from '@latex'
import { PAID_FEATURES } from '../src/data/plans'

describe('plan copy', () => {
  it('quotes the real number of resume templates', () => {
    const line = PAID_FEATURES.find((f) => /templates/.test(f))!
    expect(line).toContain(`${TEMPLATES.length} ATS-safe`)
  })
})
