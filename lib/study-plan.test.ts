import { describe, expect, it } from 'vitest'
import { buildPlan, planBooks, planLineParts, readPlan, type PlanChapter, type PlanSettings } from './study-plan'
import { addDays, weekdayOf } from './study-days'

const MON = '2026-12-28'
const EVERY = [0, 1, 2, 3, 4, 5, 6]
const settings = (over: Partial<PlanSettings> = {}): PlanSettings => ({ v: 1, examDate: null, days: EVERY, subjects: ['biology'], startedOn: MON, ...over })
const ch = (id: number, over: Partial<PlanChapter> = {}): PlanChapter => ({ topicId: id, textbookId: 1, name: `Chapter ${id}`, subject: 'Biology', art: null, standing: 'none', score: null, ...over })
const book = (n: number, over: Partial<PlanChapter> = {}) => Array.from({ length: n }, (_, i) => ch((over.textbookId ?? 1) * 100 + i, over))

describe('reading saved settings', () => {
  it('keeps what makes sense and drops the rest', () => {
    expect(readPlan({ days: [1, 1, 9, 3], subjects: [' Biology ', 'biology', 4], examDate: 'soon', startedOn: MON })).toEqual({ v: 1, examDate: null, days: [1, 3], subjects: ['biology'], startedOn: MON })
    expect(readPlan({ days: [], subjects: ['x'], startedOn: MON })).toBeNull()
    expect(readPlan(null)).toBeNull()
  })
})

describe('the books', () => {
  it('takes the fullest one for each subject, in the student’s order', () => {
    const books = [{ id: 1, subject: 'Biology', chapters: [1] }, { id: 2, subject: 'Biology', chapters: [1, 2] }, { id: 3, subject: 'Physics', chapters: [1] }]
    expect(planBooks(books, ['physics', 'biology', 'art']).map((b) => b.id)).toEqual([3, 2])
  })
})

describe('the plan', () => {
  it('opens an untested subject with a check, then its chapters in book order', () => {
    const p = buildPlan({ settings: settings(), chapters: book(4), today: MON })
    expect(p.sessions.map((s) => s.kind)).toEqual(['check', 'new', 'new', 'new', 'new'])
    expect(p.sessions[0]).toMatchObject({ day: MON, href: '/practice?spread=1' })
    expect(p.sessions[1]).toMatchObject({ day: addDays(MON, 1), title: 'Chapter 100' })
    expect(p.toDo).toBe(4)
  })
  it('puts gaps first, worst first, and leaves solid chapters out', () => {
    const p = buildPlan({
      settings: settings(),
      chapters: [ch(1, { standing: 'solid' }), ch(2, { standing: 'gap', score: 40 }), ch(3), ch(4, { standing: 'gap', score: 15 }), ch(5, { standing: 'shaky' })],
      today: MON,
    })
    expect(p.sessions.map((s) => s.topicId)).toEqual([4, 2, 5, 3])
    expect(p.sessions[0]).toMatchObject({ kind: 'fix', why: '15% last time', href: '/studylab/gap-map?chapter=4' })
  })
  it('takes the subjects in turn', () => {
    const p = buildPlan({
      settings: settings({ subjects: ['biology', 'physics'] }),
      chapters: [ch(1, { standing: 'solid' }), ch(2), ch(3), ch(11, { subject: 'Physics', textbookId: 2, standing: 'solid' }), ch(12, { subject: 'Physics', textbookId: 2 })],
      today: MON,
    })
    expect(p.sessions.map((s) => s.topicId)).toEqual([2, 12, 3])
  })
  it('uses only study days, and none on or after the exam', () => {
    const p = buildPlan({ settings: settings({ days: [1, 3], examDate: '2027-01-18' }), chapters: book(3), today: MON })
    expect(p.sessions.every((s) => [1, 3].includes(weekdayOf(s.day)) && s.day < '2027-01-18')).toBe(true)
    expect(p.studyDays).toBe(6)
    expect(p.daysToExam).toBe(21)
  })
  it('does more a day when it has to, evenly, and ends on mixed papers', () => {
    const p = buildPlan({ settings: settings({ examDate: addDays(MON, 20) }), chapters: book(30, { standing: 'shaky' }), today: MON })
    expect(p.perDay).toBe(2)
    expect(p.leftOver).toBe(0)
    expect(p.sessions.filter((s) => s.kind === 'firm')).toHaveLength(30)
    expect(p.sessions.slice(-3).every((s) => s.kind === 'mix')).toBe(true)
    const perDay = new Map<string, number>()
    for (const s of p.sessions) perDay.set(s.day, (perDay.get(s.day) ?? 0) + 1)
    expect(Math.max(...perDay.values())).toBe(2)
  })
  it('says what will not fit instead of hiding it', () => {
    const p = buildPlan({ settings: settings({ examDate: addDays(MON, 4) }), chapters: book(20, { standing: 'shaky' }), today: MON })
    expect(p.perDay).toBe(3)
    expect(p.leftOver).toBe(8)
    expect(JSON.stringify(planLineParts(p))).toContain('8 won’t fit')
  })
  it('moves on once today is done, and carries a missed day over', () => {
    const chapters = [ch(1, { standing: 'gap', score: 10 }), ch(2)]
    const done = { day: MON, quizzes: [{ topicId: 9, subject: 'Biology', pct: 80 }], lessons: 0, cards: 0 }
    const after = buildPlan({ settings: settings(), chapters, today: MON, done })
    expect(after.doneToday).toBe(true)
    expect(after.next?.day).toBe(addDays(MON, 1))
    // Nothing done on Monday: Tuesday opens with the same chapter.
    expect(buildPlan({ settings: settings(), chapters, today: addDays(MON, 1) }).next).toMatchObject({ topicId: 1, day: addDays(MON, 1) })
  })
  it('answers calmly when there is nothing to plan', () => {
    expect(buildPlan({ settings: settings(), chapters: [], today: MON }).next).toBeNull()
    expect(planLineParts(buildPlan({ settings: settings({ examDate: MON }), chapters: book(2), today: MON }))[0]).toContain('has passed')
  })
})
