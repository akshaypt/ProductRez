import { existsSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { TEMPLATES, templateById } from '@latex'
import { autoTitle, displayTitle, timeAgo } from '../src/lib/resumeTitle'
import { emptyResume, sampleResume } from '../src/lib/resume'
import { ordered, recommendedFor } from '../src/components/writer/TemplateGallery'

describe('resume title', () => {
  const named = sampleResume('us')
  it('uses the person\'s name until they type their own', () => {
    expect(autoTitle(named)).toBe('Alex Morgan – Resume')
    expect(displayTitle({ title: '', data: named })).toBe('Alex Morgan – Resume')
    expect(displayTitle({ title: 'PM applications', data: named })).toBe('PM applications')
  })
  it('replaces the old generic names, so existing resumes read well', () => {
    for (const g of ['My PM resume', 'My resume', 'Imported from score', 'Sample PM resume', 'New resume']) {
      expect(displayTitle({ title: g, data: named }), g).toBe('Alex Morgan – Resume')
    }
  })
  it('keeps "(copy)" on a copy of an automatic title', () => {
    expect(displayTitle({ title: 'New resume (copy)', data: named })).toBe('Alex Morgan – Resume (copy)')
    expect(displayTitle({ title: 'Alex Morgan – Resume (copy)', data: named })).toBe('Alex Morgan – Resume (copy)')
  })
  it('says "Untitled resume" when there is no name', () => {
    expect(displayTitle({ title: '', data: emptyResume() })).toBe('Untitled resume')
  })
  it('describes how long ago in plain words', () => {
    const now = Date.parse('2026-11-28T12:00:00Z')
    expect(timeAgo('2026-11-28T11:59:40Z', now)).toBe('just now')
    expect(timeAgo('2026-11-28T11:30:00Z', now)).toBe('30 min ago')
    expect(timeAgo('2026-11-28T07:00:00Z', now)).toBe('5 h ago')
    expect(timeAgo('2026-11-25T12:00:00Z', now)).toBe('3 d ago')
  })
})

describe('templates', () => {
  it('has a thumbnail for every template (run scripts/make-template-thumbs.mjs if one is missing)', () => {
    for (const t of TEMPLATES) expect(existsSync(new URL(`../public/templates/${t.id}.png`, import.meta.url).pathname), t.id).toBe(true)
  })
  it('offers each template\'s default accent among its choices, and looks each up by id', () => {
    for (const t of TEMPLATES) {
      expect(t.accentChoices.map((c) => c.toUpperCase())).toContain(t.accentDefault.toUpperCase())
      expect(templateById(t.id).id).toBe(t.id)
    }
  })
  it('includes the Signature template and recommends only templates that exist', () => {
    expect(TEMPLATES.map((t) => t.id)).toContain('signature')
    for (const stage of ['apm', 'pm', 'senior']) for (const id of recommendedFor(stage)) expect(TEMPLATES.map((t) => t.id)).toContain(id)
  })
})

describe('samples', () => {
  it('has an Indian sample that reads like an Indian resume', () => {
    const s = sampleResume('in')
    expect(s.basics.phone).toMatch(/^\+91/)
    expect(s.basics.location).toMatch(/India/)
    expect(JSON.stringify(s)).toMatch(/Rs\.\d+ Cr/)
  })
  it('keeps the US sample for everyone else', () => {
    expect(sampleResume().basics.phone).toMatch(/^\+1/)
    expect(sampleResume('us').basics.name).toBe('Alex Morgan')
  })
})

describe('blank resume', () => {
  it('an empty resume has nothing to preview or score', async () => {
    const { hasContent } = await import('../src/lib/resume')
    expect(hasContent(emptyResume())).toBe(false)
    const ws = emptyResume(); ws.basics.name = '   '; ws.experience[0].bullets[0] = ' '
    expect(hasContent(ws)).toBe(false)
  })
  it('any printed field counts', async () => {
    const { hasContent } = await import('../src/lib/resume')
    expect(hasContent(sampleResume('us'))).toBe(true)
    const a = emptyResume(); a.basics.name = 'Sam'
    expect(hasContent(a)).toBe(true)
    const b = emptyResume(); b.experience[0].bullets[2] = 'Shipped X'
    expect(hasContent(b)).toBe(true)
    const c = emptyResume(); c.skills[0].items = 'SQL'
    expect(hasContent(c)).toBe(true)
  })
})

describe('recommended template', () => {
  it('is one template, Signature, listed first for every level', () => {
    for (const stage of ['apm', 'pm', 'senior', 'lead']) {
      expect(recommendedFor(stage)).toEqual(['signature'])
      expect(ordered(recommendedFor(stage))[0].id).toBe('signature')
      expect(ordered(recommendedFor(stage))).toHaveLength(TEMPLATES.length)
    }
  })
})
