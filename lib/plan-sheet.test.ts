import { describe, expect, it } from 'vitest'
import { freeLeft, sheetWords } from './plan-sheet'
import { buildSubscriptionSnapshot } from './subscription'

const snap = (over: Record<string, unknown> = {}) => buildSubscriptionSnapshot({ id: 'u', role: 'student', ...over })

describe('what is still free', () => {
  it('counts both, one, or neither', () => {
    expect(freeLeft(snap())).toBe('two quizzes and a full lesson')
    expect(freeLeft(snap({ free_assessments_used: 1, lessons_started: 1, first_lesson_status: 'active' }))).toBe('one quiz')
    expect(freeLeft(snap({ free_assessments_used: 2, lessons_started: 1 }))).toBeNull()
  })
})

describe('the plan sheet', () => {
  it('points a student whose free lesson is a ready-made one to it', () => {
    const w = sheetWords(snap({ class: 'Grade 8', country: 'RW', curriculum: 0 }), 'study', 'Black holes')
    expect(w).toMatchObject({ title: 'Your free lesson is waiting', pickLesson: true, openLessonId: null })
    expect(w.sub).toContain('Black holes')
  })
  it('names what was just finished', () => {
    const s = snap({ free_assessments_used: 2, lessons_started: 1, first_lesson_id: 'x', first_lesson_status: 'completed' })
    expect(sheetWords(s, 'study', 'Diffusion')).toEqual({ title: 'That was your free lesson', sub: 'Kana can teach you Diffusion next.', openLessonId: null })
    expect(sheetWords(s, 'assessment').title).toBe('You’ve used your two free quizzes')
  })
  it('sends a student back to a free lesson they have not finished', () => {
    const s = snap({ lessons_started: 1, first_lesson_id: 'x', first_lesson_status: 'active' })
    expect(sheetWords(s, 'study')).toMatchObject({ title: 'Your free lesson is still open', openLessonId: 'x' })
  })
  it('does not rush someone who has free things left', () => {
    expect(sheetWords(snap(), 'plan').sub).toBe('You still have two quizzes and a full lesson free, so there’s no rush.')
  })
  it('knows a plan that ran out', () => {
    const s = snap({ subscription_status: 'active', subscription_expires_at: '2020-03-12T10:00:00Z', lessons_started: 9, free_assessments_used: 2 })
    expect(sheetWords(s, 'study').title).toBe('Your subscription ended on 12 March')
  })
})
