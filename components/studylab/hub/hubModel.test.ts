import { describe, it, expect } from 'vitest'
import type { HubLesson } from '@/lib/studylab/hubLessons'
import type { PersonaSnapshot, WeakArea } from '@/lib/studylab/persona'
import {
  fileKind, gapKey, gapLessonBody, gapTally, gapWord, glyphFor, groupHistory, historyGroup, historyOrder,
  homeworkTitle, isQuestionPaste, openLessons, shortDate,
} from './hubModel'

const lesson = (over: Partial<HubLesson> = {}): HubLesson => ({
  id: 'a', title: 'Fractions', subject: 'Mathematics', origin: 'scratch', current_step: 0,
  status: 'active', created_at: '2026-11-01T10:00:00', updated_at: '2026-11-01T10:00:00', ...over,
})

const area = (over: Partial<WeakArea> = {}): WeakArea => ({
  kind: 'subtopic', label: 'Enzymes', subjectName: 'Biology', status: 'gap', accuracy: 30,
  textbook_id: 7, topic_id: 11, subtopic_id: 42, last_assessed: null, ...over,
})

// A Saturday afternoon, local time.
const NOW = new Date(2026, 10, 28, 15, 0)
const at = (month: number, day: number, year = 2026) => new Date(year, month, day, 9, 30).toISOString()

describe('the Continue list', () => {
  it('holds every lesson not finished, in the order they came', () => {
    const list = [lesson({ id: 'done', status: 'completed' }), lesson({ id: 'b', current_step: 2 }), lesson({ id: 'c' })]
    expect(openLessons(list).map((l) => l.id)).toEqual(['b', 'c'])
  })
})

describe('the History list', () => {
  it('puts the most recently touched lesson first, whatever order they arrived in', () => {
    const list = [lesson({ id: 'old', updated_at: at(9, 2) }), lesson({ id: 'new', updated_at: at(10, 27) }), lesson({ id: 'mid', updated_at: at(10, 3) })]
    expect(historyOrder(list).map((l) => l.id)).toEqual(['new', 'mid', 'old'])
  })
  it('does not reorder the list it was given', () => {
    const list = [lesson({ id: 'x', updated_at: at(9, 2) }), lesson({ id: 'y', updated_at: at(10, 27) })]
    historyOrder(list)
    expect(list.map((l) => l.id)).toEqual(['x', 'y'])
  })

  it('names the day, the week, the rest of the month, then older months', () => {
    expect(historyGroup(at(10, 28), NOW)).toBe('Today')
    expect(historyGroup(at(10, 27), NOW)).toBe('This week')
    expect(historyGroup(at(10, 22), NOW)).toBe('This week')
    expect(historyGroup(at(10, 21), NOW)).toBe('Earlier in November')
    expect(historyGroup(at(9, 30), NOW)).toBe('October')
    expect(historyGroup(at(11, 20, 2025), NOW)).toBe('December 2025')
  })
  it('an unreadable date still lands somewhere', () => {
    expect(historyGroup('not a date', NOW)).toBe('Earlier')
  })

  it('groups runs of lessons under one heading each', () => {
    const list = historyOrder([
      lesson({ id: 'a', updated_at: at(10, 28) }), lesson({ id: 'b', updated_at: at(10, 26) }),
      lesson({ id: 'c', updated_at: at(10, 25) }), lesson({ id: 'd', updated_at: at(9, 3) }),
    ])
    expect(groupHistory(list, NOW).map((g) => [g.label, g.lessons.map((l) => l.id)])).toEqual([
      ['Today', ['a']], ['This week', ['b', 'c']], ['October', ['d']],
    ])
  })

  it('says a date short, with the year only when it is not this one', () => {
    expect(shortDate(at(10, 8), NOW)).toBe('Nov 8')
    expect(shortDate(at(11, 8, 2025), NOW)).toBe('Dec 8, 2025')
    expect(shortDate('nope', NOW)).toBe('')
  })
})

describe('the gaps list', () => {
  it('says gap for a gap and shaky for one still developing, never "broken"', () => {
    expect(gapWord('gap')).toEqual({ word: 'Gap', tone: 'bad' })
    expect(gapWord('developing')).toEqual({ word: 'Shaky', tone: 'warn' })
  })

  const persona = (summary: Partial<PersonaSnapshot['summary']>): PersonaSnapshot => ({
    hasHistory: true, weekQuizzes: 0, weekAvg: null, weakAreas: [], headline: '', subline: '',
    summary: { gaps: 0, developing: 0, mastered: 0, subjects: 1, ...summary },
  })
  it('counts what is left to close and what is developing, and nothing it has none of', () => {
    expect(gapTally(persona({ gaps: 3, developing: 2, mastered: 9 }))).toBe('3 to close, 2 developing')
    expect(gapTally(persona({ developing: 1 }))).toBe('1 developing')
    expect(gapTally(persona({}))).toBe('')
    expect(gapTally(null)).toBe('')
  })

  it('builds a lesson aimed at the gap, exactly as the old Study button did', () => {
    expect(gapLessonBody(area(), 'u1')).toEqual({
      user_id: 'u1', title: 'Mastering Enzymes', subject: 'Biology', origin: 'gap',
      textbook_id: 7, topic_id: 11, subtopic_id: 42,
    })
    expect(gapLessonBody(area({ kind: 'topic', subtopic_id: undefined }), 'u1').subtopic_id).toBeNull()
  })
  it('tells a topic from one of its subtopics', () => {
    expect(gapKey(area())).not.toBe(gapKey(area({ kind: 'topic', subtopic_id: undefined })))
  })
})

describe('what the box does with a paste', () => {
  it('a topic stays a topic', () => {
    expect(isQuestionPaste('why leaves are green')).toBe(false)
  })
  it('a question off a sheet becomes homework', () => {
    expect(isQuestionPaste('Solve:\n2x + y = 7\nx - y = 2')).toBe(true)
    expect(isQuestionPaste('A'.repeat(121))).toBe(true)
  })
  it('homework with no photo is named from its first line', () => {
    expect(homeworkTitle('  Solve the pair\n2x + y = 7')).toBe('Solve the pair')
    expect(homeworkTitle('   ')).toBe('Homework problem')
    expect(homeworkTitle('B'.repeat(90))).toHaveLength(70)
  })
})

describe('files the box takes', () => {
  it('photos, PDFs and plain text, by type or by name', () => {
    expect(fileKind({ type: 'image/jpeg', name: 'IMG_1.jpg' })).toBe('image')
    expect(fileKind({ type: 'application/pdf', name: 'sheet.pdf' })).toBe('pdf')
    expect(fileKind({ type: '', name: 'Sheet.PDF' })).toBe('pdf')
    expect(fileKind({ type: 'text/plain', name: 'q.txt' })).toBe('text')
  })
  it('anything else is refused', () => {
    expect(fileKind({ type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', name: 'q.docx' })).toBeNull()
  })
})

describe('the picture on a lesson tile', () => {
  it('follows the subject, with chemistry and physics told apart', () => {
    expect(glyphFor('Biology')).toBe('leaf')
    expect(glyphFor('Mathematics')).toBe('root')
    expect(glyphFor('Physics')).toBe('bolt')
    expect(glyphFor('Chemistry')).toBe('flask')
    expect(glyphFor('Economics')).toBe('chart')
    expect(glyphFor('History')).toBe('clock')
    expect(glyphFor('English Language')).toBe('book')
    expect(glyphFor('Geography')).toBe('globe')
    expect(glyphFor('Computer Science')).toBe('code')
    expect(glyphFor(null)).toBe('page')
  })
})
