import { describe, expect, it } from 'vitest'
import { classLabel, curriculumOptions, defaultClassFor, normalizeClassName } from './student-class'

describe('student class model', () => {
  it('normalises class names', () => {
    expect(normalizeClassName('Grade1')).toBe('Grade 1')
    expect(normalizeClassName(' grade 10 ')).toBe('Grade 10')
    expect(normalizeClassName('SS1')).toBe('SS1')
    expect(normalizeClassName('JSS1')).toBe('JSS1')
    expect(normalizeClassName('P4')).toBe('P4')
  })

  it('lists school curricula only, in registry order', () => {
    const rw = curriculumOptions('RW').map((c) => c.numeric)
    expect(rw).toContain(0)
    expect(rw).toContain(1)
    const ng = curriculumOptions('NG').map((c) => c.numeric)
    expect(ng).toContain(2)
    expect(ng).not.toContain(3)
    expect(ng).not.toContain(4)
  })

  it('labels classes', () => {
    expect(classLabel({ className: 'Grade 10', curriculum: 1 })).toBe('Grade 10 · Cambridge IGCSE')
    // Cambridge is named by its course, always with "Cambridge" (a Rwandan "Primary" is another thing).
    expect(classLabel({ className: 'Grade 9', curriculum: 1 })).toBe('Grade 9 · Cambridge Lower Secondary')
    expect(classLabel({ className: 'Grade1', curriculum: 1 })).toBe('Grade 1 · Cambridge Primary')
    expect(classLabel({ className: 'Grade 12', curriculum: 1 })).toBe('Grade 12 · Cambridge AS Level')
    expect(classLabel({ className: 'Grade 10', curriculum: 0 })).toBe('Grade 10 · REB (S4)')
    expect(classLabel({ className: 'Grade 7', curriculum: 0 })).toBe('Grade 7 · REB (S1)')
    expect(classLabel({ className: 'SS1', curriculum: 2 })).toBe('SS1 · NERDC')
  })

  it('defaults the class', () => {
    expect(defaultClassFor({ class: 'Year 9', country: 'RW' })).toEqual({
      className: 'Grade 10',
      curriculum: curriculumOptions('RW')[0].numeric,
    })
    expect(defaultClassFor({ class: 'Grade 12', country: 'RW', curriculum: 1 })).toEqual({
      className: 'Grade 12',
      curriculum: 1,
    })
    expect(defaultClassFor({ class: 'Grade1', country: 'RW' }).className).toBe('Grade 1')
    expect(defaultClassFor({ class: '', country: 'NG' })).toEqual({ className: 'SS1', curriculum: 2 })
    expect(defaultClassFor({ country: 'KE' }).className).toBe('Grade 10')
  })
})
