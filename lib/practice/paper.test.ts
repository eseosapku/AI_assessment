import { describe, it, expect } from 'vitest'
import {
  DEFAULT_SETTINGS, withStyle, partsLine, addChapter, buildPayload,
  type CustomSource, type Paper, type PaperLine,
} from './paper'
import { normalizeNotes, type QuizScope } from '@/lib/quiz-topic'
import { PDF_TEXT_MAX_CHARS } from '@/lib/pdf-upload'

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

describe('partsLine for a typed topic that matched one part', () => {
  it('names the chapter the part is in', () => {
    expect(partsLine(line({ chapterName: 'Photosynthesis', parts: [{ id: 9, name: 'Photosynthesis' }], partCount: 0, partOf: 'Plant nutrition' }))).toBe('Part of Plant nutrition')
  })
})

describe('buildPayload for a paper with no chapters (Type a topic, Notes or PDF)', () => {
  const scope: QuizScope = { subject: 'Biology', topic: 'Photosynthesis', focusAreas: ['Light reactions', 'Limiting factors', 'Leaf structure'], teachable: true }
  const custom = (c: CustomSource, settings = DEFAULT_SETTINGS): Paper => ({ lines: [], settings, custom: c })
  const NOTES = '  Photosynthesis is the process plants use to make glucose from carbon dioxide and water, using light energy absorbed by chlorophyll in the chloroplasts.  '
  const shared = {
    style: 'Test Style (Textbooks)', questionType: 'mcq', difficultyLevel: 'average', count: 10, customTime: null,
    curriculum: 'cambridge', class_name: 'Grade 9', className: 'Grade 9', grade: 9, user_id: 'u1', aiModel: 'm1',
    textbook_id: null, topic_ids: [], subtopic_ids: [],
  }

  it('writes from the normalised notes, named by the scope', () => {
    expect(buildPayload(custom({ kind: 'notes', notes: NOTES, scope }), ctx)).toEqual({
      ...shared,
      subject: 'Photosynthesis',
      topics: ['Light reactions', 'Limiting factors', 'Leaf structure'],
      subjectDomainHint: 'Biology',
      sourceText: normalizeNotes(NOTES),
      sourceName: 'Photosynthesis',
    })
  })

  it('calls notes with no scope yet "My notes", with no subject hint', () => {
    const p = buildPayload(custom({ kind: 'notes', notes: NOTES }), ctx)
    expect(p.sourceText).toBe(normalizeNotes(NOTES))
    expect(p.sourceName).toBe('My notes')
    expect(p.subject).toBe('My notes')
    expect(p.topics).toEqual(['My notes'])
    expect('subjectDomainHint' in p).toBe(false)
    expect('sourceKind' in p).toBe(false)
  })

  it('refuses notes under the minimum', () => {
    expect(() => buildPayload(custom({ kind: 'notes', notes: 'too short' }), ctx)).toThrow('Paper is empty')
  })

  it('writes from a PDF, its focus first when there is one', () => {
    const figures = [{ id: 'pdf-1', page: 3 }]
    const pdf = { filename: 'Chapter 6 Plant nutrition.pdf', text: 'Leaves are adapted for photosynthesis. '.repeat(5), figures }
    const p = buildPayload(custom({ kind: 'pdf', pdf, prompt: '  limiting factors ' }), ctx)
    expect(p.sourceKind).toBe('pdf')
    expect(p.sourceText).toBe(`Focus: limiting factors\n\n${pdf.text}`)
    expect(p.sourceName).toBe('Chapter 6 Plant nutrition')
    expect(p.sourceFigures).toBe(figures)
    expect(p.textbook_id).toBeNull()
    const plain = buildPayload(custom({ kind: 'pdf', pdf, prompt: '   ' }), ctx)
    expect(plain.sourceText).toBe(pdf.text)
  })

  it('trims a long PDF at the writer’s limit', () => {
    const pdf = { filename: 'big.pdf', text: 'x'.repeat(PDF_TEXT_MAX_CHARS + 500), figures: [] }
    const p = buildPayload(custom({ kind: 'pdf', pdf, prompt: 'cells' }), ctx)
    expect((p.sourceText as string).length).toBe(PDF_TEXT_MAX_CHARS)
    expect((p.sourceText as string).startsWith('Focus: cells\n\n')).toBe(true)
  })

  it('names an unnamed PDF "My PDF" and refuses a missing one', () => {
    expect(buildPayload(custom({ kind: 'pdf', pdf: { filename: '.pdf', text: 'y'.repeat(200), figures: [] } }), ctx).sourceName).toBe('My PDF')
    expect(() => buildPayload(custom({ kind: 'pdf' }), ctx)).toThrow('Paper is empty')
  })

  it('writes a typed topic from what it knows: the picked parts, or all of them', () => {
    const all = buildPayload(custom({ kind: 'topic', topic: 'photosynthesis', scope }), ctx)
    expect(all.subject).toBe('Photosynthesis')
    expect(all.topics).toEqual(scope.focusAreas)
    expect(all.subjectDomainHint).toBe('Biology')
    expect('sourceText' in all).toBe(false)
    const picked = buildPayload(custom({ kind: 'topic', topic: 'photosynthesis', scope, areas: ['Limiting factors'] }), ctx)
    expect(picked.topics).toEqual(['Limiting factors'])
  })

  it('writes a typed topic before its scope has come back', () => {
    const p = buildPayload(custom({ kind: 'topic', topic: '  the   french revolution ' }), ctx)
    expect(p.subject).toBe('the french revolution')
    expect(p.topics).toEqual(['the french revolution'])
    expect('subjectDomainHint' in p).toBe(false)
    expect(() => buildPayload(custom({ kind: 'topic', topic: '??' }), ctx)).toThrow('Paper is empty')
  })

  it('keeps the paper’s settings', () => {
    const p = buildPayload(custom({ kind: 'topic', topic: 'volcanoes' }, { ...withStyle(DEFAULT_SETTINGS, 'exam'), timer: 45 }), ctx)
    expect(p.style).toBe('Exam Style (Past Papers)')
    expect('questionType' in p).toBe(false)
    expect(p.customTime).toBe(45)
  })
})
