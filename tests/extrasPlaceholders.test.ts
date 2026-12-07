import { describe, expect, it } from 'vitest'
import { emptyResume } from '../src/lib/resume'
import { placeholderSpots } from '../src/lib/placeholders'

describe('placeholderSpots with extra sections', () => {
  it('names the extra section that still has a blank', () => {
    const d = emptyResume()
    d.extras = [
      { id: 'a', title: 'Certifications', items: ['CSPO, Scrum Alliance, 2023'] },
      { id: 'b', title: 'Achievements', items: ['Grew usage by [X%]'] },
    ]
    expect(placeholderSpots(d)).toEqual(['achievements'])
  })
})
