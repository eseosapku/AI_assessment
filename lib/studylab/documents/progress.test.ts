import { describe, expect, it } from 'vitest'
import { nextPart, partPlace, type PartLesson } from './progress'
import { partQuizPayload } from './quiz'
import type { DocSection } from './types'

const parts: DocSection[] = ['p1', 'p2', 'p3'].map((id, i) => ({ id, title: id, about: '', points: [], from: i + 1, to: i + 1 }))
const l = (over: Partial<PartLesson>): PartLesson => ({ id: 'l', section: 'p1', status: 'active', phase: 'teaching', step_index: 1, steps: 3, ...over })

describe('where a part stands', () => {
  it('is the furthest of its lessons', () => {
    expect(partPlace('p1', [])).toEqual({ place: { kind: 'new' }, lessonId: null })
    expect(partPlace('p1', [l({})])).toEqual({ place: { kind: 'underway', at: 2, total: 3 }, lessonId: 'l' })
    expect(partPlace('p1', [l({}), l({ id: 'm', phase: 'done' })])).toEqual({ place: { kind: 'completed' }, lessonId: 'm' })
  })
  it('a lesson opened but not begun is opened again, not made twice', () => {
    expect(partPlace('p1', [l({ phase: 'planning', step_index: null, steps: 0 })])).toEqual({ place: { kind: 'new' }, lessonId: 'l' })
  })
  it('next is the one started, then the first not done, then nothing', () => {
    expect(nextPart(parts, [])).toBe('p1')
    expect(nextPart(parts, [l({ phase: 'done' })])).toBe('p2')
    expect(nextPart(parts, [l({ section: 'p3' })])).toBe('p3')
    expect(nextPart(parts, parts.map((p) => l({ section: p.id, phase: 'done' })))).toBeNull()
  })
})

it('a quiz on a part carries its words and no book', () => {
  const q = partQuizPayload({ title: 'Osmosis', subject: 'Biology', text: 'water moves' }, { userId: 'u', className: 'S2' })
  expect(q).toMatchObject({ subject: 'Osmosis', subjectDomainHint: 'Biology', topics: ['Osmosis'], sourceText: 'water moves', textbook_id: null, className: 'S2' })
  expect(q).not.toHaveProperty('lessonQuiz')
})
