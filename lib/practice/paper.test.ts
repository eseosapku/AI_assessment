import { describe, it, expect } from 'vitest'
import {
  DEFAULT_SETTINGS, withStyle, partsLine, addChapter, buildPayload,
  type Paper, type PaperLine,
} from './paper'

const line = (over: Partial<PaperLine> = {}): PaperLine => ({
  bookId: 7, subject: 'Biology', chapterId: 21, chapterName: 'Cells', art: null,
  parts: 'whole', partCount: 4, ...over,
})
const ctx = { userId: 'u1', classChoice: { className: 'Grade 9', curriculum: 3 }, curriculumSlug: 'cambridge', aiModel: 'm1' }
const paper = (lines: PaperLine[], settings = DEFAULT_SETTINGS): Paper => ({ lines, settings })

describe('withStyle', () => {
  it('clamps count for exam', () => {
    expect(withStyle(DEFAULT_SETTINGS, 'exam').count).toBe(10)
    expect(withStyle({ ...DEFAULT_SETTINGS, count: 40 }, 'exam').count).toBe(10)
    expect(withStyle({ ...DEFAULT_SETTINGS, count: 20 }, 'exam').count).toBe(10)
  })
  it('keeps 5 in exam', () => {
    expect(withStyle({ ...DEFAULT_SETTINGS, count: 5 }, 'exam').count).toBe(5)
  })
  it('restores remembered count and answers', () => {
    const exam = withStyle(DEFAULT_SETTINGS, 'exam')
    const back = withStyle(exam, 'practice', { ...DEFAULT_SETTINGS, count: 40, answers: 'interactive' })
    expect(back.style).toBe('practice')
    expect(back.count).toBe(40)
    expect(back.answers).toBe('interactive')
  })
})

describe('partsLine', () => {
  it('describes whole and picked', () => {
    expect(partsLine(line())).toBe('Whole chapter')
    expect(partsLine(line({ parts: [{ id: 1, name: 'a' }], partCount: 0 }))).toBe('Whole chapter')
    expect(partsLine(line({ parts: [{ id: 1, name: 'a' }, { id: 2, name: 'b' }] }))).toBe('2 of 4 parts')
  })
})

describe('addChapter', () => {
  it('replaces lines for a different subject', () => {
    const r = addChapter(paper([line()]), line({ subject: 'Physics', bookId: 9, chapterId: 5 }))
    expect(r.replaced).toEqual({ subject: 'Biology', bookId: 7 })
    expect(r.paper.lines).toHaveLength(1)
    expect(r.paper.lines[0].subject).toBe('Physics')
  })
  it('replaces lines for the same subject from a different book', () => {
    const r = addChapter(paper([line()]), line({ bookId: 8, chapterId: 30 }))
    expect(r.replaced).toEqual({ subject: 'Biology', bookId: 7 })
    expect(r.paper.lines.map(l => l.chapterId)).toEqual([30])
  })
  it('replaces a duplicate chapter, never duplicates', () => {
    const r = addChapter(paper([line(), line({ chapterId: 22, chapterName: 'Genes' })]), line({ parts: [{ id: 1, name: 'a' }] }))
    expect(r.replaced).toBeNull()
    expect(r.paper.lines).toHaveLength(2)
    expect(r.paper.lines.find(l => l.chapterId === 21)!.parts).toEqual([{ id: 1, name: 'a' }])
  })
  it('appends another chapter of the same subject', () => {
    const r = addChapter(paper([line()]), line({ chapterId: 22 }))
    expect(r.replaced).toBeNull()
    expect(r.paper.lines).toHaveLength(2)
  })
  it('adds to an empty paper', () => {
    const r = addChapter(paper([]), line())
    expect(r.replaced).toBeNull()
    expect(r.paper.lines).toHaveLength(1)
  })
})

describe('buildPayload', () => {
  it('builds a practice payload', () => {
    expect(buildPayload(paper([line()]), ctx)).toEqual({
      style: 'Test Style (Textbooks)', questionType: 'mcq', difficultyLevel: 'average', count: 10,
      customTime: null, textbook_id: 7, topic_ids: [21], subtopic_ids: [], topics: ['Cells'],
      subject: 'Biology', curriculum: 'cambridge', class_name: 'Grade 9', className: 'Grade 9',
      grade: 9, user_id: 'u1', aiModel: 'm1',
    })
  })
  it('refuses an empty paper', () => {
    expect(() => buildPayload(paper([]), ctx)).toThrow('Paper is empty')
  })
  it('omits questionType in exam', () => {
    const p = buildPayload(paper([line()], withStyle(DEFAULT_SETTINGS, 'exam')), ctx)
    expect(p.style).toBe('Exam Style (Past Papers)')
    expect('questionType' in p).toBe(false)
  })
  it('uses picked parts and several chapters', () => {
    const p = buildPayload(paper([
      line({ parts: [{ id: 3, name: 'x' }, { id: 4, name: 'y' }] }),
      line({ chapterId: 22, chapterName: 'Genes' }),
    ]), ctx)
    expect(p.subtopic_ids).toEqual([3, 4])
    expect(p.topic_ids).toEqual([21, 22])
    expect(p.topics).toEqual(['Cells', 'Genes'])
  })
  it('sets the timer', () => {
    expect(buildPayload(paper([line()], { ...DEFAULT_SETTINGS, timer: 30 }), ctx).customTime).toBe(30)
  })
})
