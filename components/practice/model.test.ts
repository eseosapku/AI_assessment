import { describe, expect, it } from 'vitest'
import type { CatalogBook, CatalogChapter } from '@/lib/hooks/usePracticeCatalog'
import { DEFAULT_SETTINGS, type PaperLine } from '@/lib/practice/paper'
import type { TopicMatch } from '@/app/api/quiz-topic/match/route'
import {
  autoPick, bookChipLabel, bookLabel, classWork, dueWords, findChapters, gapsFirst, kanaLine, mixBook, mixPicks, paperMeta, paperShown, settingsWords,
  spreadPicks, subjectGroup, subjectsOf, summarise, topicHits, topSubjects,
} from './model'

const ch = (id: number, name: string, tone: 'gap' | 'shaky' | 'solid' | 'fixed' | null = null): CatalogChapter => ({
  id, number: null, name, art: null, label: tone ? { text: tone, tone } : null, gap: tone === 'gap',
})
const book = (id: number, subject: string, title: string, chapters: CatalogChapter[]): CatalogBook => ({ id, subject, title, chapters })

const BOOKS = [
  book(1, 'Biology', 'Biology', [ch(1, 'Cells', 'shaky'), ch(2, 'Enzymes'), ch(3, 'Plant nutrition', 'gap'), ch(4, 'Transport in animals', 'gap')]),
  book(16, 'Chemistry', 'Chemistry Workbook', [ch(10, 'States of matter', 'gap'), ch(11, 'Atomic structure')]),
  book(199, 'Chemistry', 'Chemistry', [ch(20, 'States of matter', 'gap'), ch(21, 'Stoichiometry', 'solid')]),
  book(10, 'Mathematics', 'Mathematics', [ch(30, 'Number')]),
  book(200, 'Computer Science', 'Computer Science Coursebook · Cambridge', [ch(40, 'Binary')]),
]

describe('subjects', () => {
  it('groups a subject by its kind', () => {
    expect(subjectGroup('Biology')).toBe('Sciences')
    expect(subjectGroup('Additional Mathematics')).toBe('Mathematics')
    expect(subjectGroup('English as a Second Language')).toBe('Languages')
    expect(subjectGroup('Computer Science')).toBe('Technology')
    expect(subjectGroup('Business Studies')).toBe('Business')
    expect(subjectGroup('History')).toBe('Humanities')
    expect(subjectGroup('Music')).toBe('Arts and skills')
  })

  it('gathers a subject’s books and counts each gap name once', () => {
    const s = subjectsOf(BOOKS)
    const chem = s.find((x) => x.key === 'chemistry')!
    expect(chem.books.map((b) => b.id)).toEqual([16, 199])
    expect(chem.chapters).toBe(4)
    expect(chem.gaps).toBe(1)
    expect(chem.tried).toBe(2)
    expect(s.map((x) => x.name)).toEqual(['Biology', 'Chemistry', 'Mathematics', 'Computer Science'])
  })

  it('puts the subjects with the most results first, then the student’s own', () => {
    const s = subjectsOf(BOOKS)
    expect(topSubjects(s)).toEqual(['biology', 'chemistry', 'mathematics'])
    expect(topSubjects(s.map((x) => ({ ...x, tried: 0 })), ['Computer Science'])).toEqual(['computer science', 'biology', 'chemistry'])
  })
})

describe('books', () => {
  it('names a book by what its title adds to the subject', () => {
    expect(bookLabel(BOOKS[1])).toBe('Workbook')
    expect(bookLabel(BOOKS[0])).toBe('')
    expect(bookChipLabel(BOOKS[2])).toBe('Textbook')
    expect(bookLabel(BOOKS[4])).toBe('Coursebook · Cambridge')
  })

  it('says where the paper comes from', () => {
    expect(paperMeta('Grade 10', BOOKS[0], false)).toBe('Grade 10 · from your Biology textbook')
    expect(paperMeta('Grade 10', BOOKS[1], true)).toBe('Grade 10 · Chemistry workbook')
  })
})

describe('chapters', () => {
  it('sorts gaps first and keeps book order inside each state', () => {
    expect(gapsFirst(BOOKS[0].chapters).map((c) => c.id)).toEqual([3, 4, 1, 2])
  })

  it('mixes up to five gaps, or the shaky ones when there are none', () => {
    expect(mixPicks(BOOKS[0]).map((c) => c.id)).toEqual([3, 4])
    expect(mixPicks(book(9, 'X', 'X', [ch(1, 'a', 'shaky'), ch(2, 'b')])).map((c) => c.id)).toEqual([1])
    expect(mixPicks(book(9, 'X', 'X', Array.from({ length: 8 }, (_, i) => ch(i, `c${i}`, 'gap')))).length).toBe(5)
    expect(mixBook(subjectsOf(BOOKS).find((x) => x.key === 'chemistry')!)?.id).toBe(16)
  })

  it('finds chapters in every book, starts-with first, each subject’s name once', () => {
    const hits = findChapters(BOOKS, 'matter')
    expect(hits.map((h) => h.chapter.id)).toEqual([10])
    expect(findChapters(BOOKS, 'nu').map((h) => h.chapter.name)).toEqual(['Number', 'Plant nutrition'])
    expect(findChapters(BOOKS, '  ')).toEqual([])
  })
})

describe('the paper', () => {
  it('says its settings in a few words', () => {
    expect(settingsWords(DEFAULT_SETTINGS)).toBe('10 practice questions · Multiple choice · Average · Timer set by AI')
    expect(settingsWords({ ...DEFAULT_SETTINGS, style: 'exam', count: 5, timer: 30 })).toBe('5 exam questions · Average · 30 min')
  })

  it('sums a written quiz’s marks, a question with no marks counting one', () => {
    const data = { questions: [{ marks: 4 }, {}, { marks: '2' }], estimated_time: 14.6 }
    expect(summarise(data, DEFAULT_SETTINGS)).toEqual({ questions: 3, marks: 7, minutes: 15, parts: false })
    expect(summarise(data, { ...DEFAULT_SETTINGS, timer: 45 }).minutes).toBe(45)
    expect(summarise(null, DEFAULT_SETTINGS)).toEqual({ questions: 0, marks: 0, minutes: null, parts: false })
  })
})

describe('kanaLine', () => {
  const line = (over: Partial<PaperLine> = {}): PaperLine => ({ bookId: 1, subject: 'Biology', chapterId: 1, chapterName: 'Cells', art: null, parts: 'whole', partCount: 4, ...over })
  type In = Parameters<typeof kanaLine>[0]
  const base: In = { way: 'syllabus', phase: 'idle', lines: [], open: null, note: null, nudge: false, error: null, firstName: 'Kana', hasResults: true, typicalSeconds: 45, marks: 0, noBooks: false }
  const text = (o: Partial<In>) => kanaLine({ ...base, ...o }).line.map((p) => (typeof p === 'string' ? p : p.b)).join('')

  it('never counts questions while writing', () => {
    expect(text({ phase: 'writing' })).toBe('Writing your questions now. About 45 seconds.')
  })

  it('reads the paper', () => {
    expect(text({})).toBe('Tap a chapter to put it on your paper.')
    expect(text({ hasResults: false })).toBe('Hi Kana! Tap a chapter and I’ll write the paper.')
    expect(text({ lines: [line()] })).toBe('Cells is on. Add more, or Create.')
    expect(text({ lines: [line()], open: line() })).toBe('All of Cells is on. Pick parts to narrow it.')
    expect(text({ lines: [line()], open: line({ parts: [{ id: 1, name: 'a' }, { id: 2, name: 'b' }] }) })).toBe('2 of 4 parts of Cells. Create when you’re ready.')
    expect(text({ phase: 'ready', marks: 14 })).toBe('Done! 14 marks, ready when you are.')
  })

  it('says why the paper emptied after a class change, and whose books a borrowed class shows', () => {
    expect(text({ cleared: true })).toBe('New class, new books, so I cleared your paper.')
    expect(text({ borrowed: 'Grade 10 · REB (S4)' })).toBe('Just for this quiz: your Grade 10 · REB (S4) books. Tap a chapter to start.')
    // once a chapter is on, the paper speaks again
    expect(text({ cleared: true, borrowed: 'Grade 10 · REB (S4)', lines: [line()] })).toBe('Cells is on. Add more, or Create.')
    expect(text({ cleared: true, nudge: true })).toBe('Tap a chapter first. It goes on the paper.')
  })

  it('sends a class with no books to Type a topic, which works now', () => {
    expect(text({ noBooks: true })).toBe('No books for this class yet. Type a topic works for anything.')
  })

  it('reads a typed topic', () => {
    const type = (o: Partial<Extract<NonNullable<In['other']>, { way: 'type' }>>) =>
      text({ way: 'type', other: { way: 'type', q: 'enzymes', pick: null, scope: null, ...o } })
    expect(type({ q: '' })).toBe('Type any topic. I’ll find it in your books.')
    expect(type({ pick: { name: 'Enzymes', subject: 'Biology', mine: true, from: '' } })).toBe('Enzymes is in your Biology book.')
    expect(type({ pick: { name: 'Enzymes', subject: 'Biology', mine: false, from: 'Cambridge IGCSE' } })).toBe('Enzymes is in a Cambridge IGCSE Biology book.')
    expect(type({})).toBe('Not in your books, but that’s fine.')
    expect(type({ scope: { topic: 'Enzymes', areas: 6, picked: [] } })).toBe('That’s big. Which part?')
    expect(type({ scope: { topic: 'Enzymes', areas: 6, picked: ['Active sites'] } })).toBe('Active sites it is. Create when you’re ready.')
    expect(type({ scope: { topic: 'Enzymes', areas: 6, picked: ['a', 'b'] } })).toBe('2 parts of Enzymes. Create when you’re ready.')
    expect(text({ way: 'type', nudge: true, other: { way: 'type', q: '', pick: null, scope: null } })).toBe('Type a topic first. Anything you’re studying.')
    expect(text({ way: 'type', nudge: true, other: { way: 'type', q: '??', pick: null, scope: null } })).toBe('Type a topic first. Anything you’re studying.')
  })

  it('reads notes and a PDF', () => {
    const notes = (o: Partial<Extract<NonNullable<In['other']>, { way: 'notes' }>>) =>
      text({ way: 'notes', other: { way: 'notes', len: 0, pdf: null, busy: false, error: false, ...o } })
    expect(notes({})).toBe('Paste notes or drop a PDF. I’ll write from them.')
    expect(notes({ len: 100 })).toBe('A bit more, please: 20 more characters.')
    expect(notes({ len: 326 })).toBe('Got your notes. Questions come from them.')
    expect(notes({ pdf: { figures: 3 } })).toBe('Got your PDF. Its pictures can sit beside the questions.')
    expect(notes({ pdf: { figures: 0 } })).toBe('Got your PDF. Questions come from it.')
    expect(notes({ busy: true })).toBe('Reading your PDF. One moment.')
    expect(text({ way: 'notes', nudge: true, other: { way: 'notes', len: 40, pdf: null, busy: false, error: false } })).toBe('Paste at least 120 characters, or drop a PDF.')
  })

  it('reads past papers and class work', () => {
    expect(text({ way: 'past', other: { way: 'past' } })).toBe('Past papers build their own paper. Pick one on the left.')
    const cls = (o: Partial<Extract<NonNullable<In['other']>, { way: 'class' }>>) =>
      text({ way: 'class', other: { way: 'class', loading: false, classes: 1, work: 2, toDo: 1, pick: null, ...o } })
    expect(cls({ classes: 0, work: 0 })).toBe('Join a class to see its work here.')
    expect(cls({ work: 0 })).toBe('No class work yet. Nothing to do here.')
    expect(cls({})).toBe('Pick a piece of class work to start it.')
    expect(cls({ toDo: 0 })).toBe('Nothing to start right now. You’re up to date.')
    expect(cls({ pick: { title: 'Plant nutrition worksheet', due: 'Fri 11 Dec', closed: false } })).toBe('Plant nutrition worksheet is due Fri 11 Dec.')
    expect(cls({ pick: { title: 'Moles', due: null, closed: false } })).toBe('Moles has no due date.')
    expect(cls({ pick: { title: 'Moles', due: 'Mon 7 Dec', closed: true } })).toBe('The deadline for Moles has passed.')
  })
})

describe('Type a topic', () => {
  const m = (over: Partial<TopicMatch>): TopicMatch => ({ kind: 'topic', id: 0, name: '', textbookId: 0, textbookName: '', curriculumLabel: 'Cambridge IGCSE', ...over })

  it('puts the class’s own chapters first, with their pictures and states', () => {
    const hits = topicHits(BOOKS, 'plant', [])
    expect(hits.map((h) => [h.chapterName, h.mine, h.tone, h.subject])).toEqual([['Plant nutrition', true, 'gap', 'Biology']])
  })

  it('adds the server’s matches: a part of a chapter, and other curricula last', () => {
    const hits = topicHits(BOOKS, 'photosynthesis', [
      m({ kind: 'topic', id: 900, name: 'Photosynthesis', textbookId: 555, textbookName: 'Cambridge IGCSE Biology Coursebook' }),
      m({ kind: 'subtopic', id: 77, name: 'Photosynthesis', textbookId: 1, textbookName: 'Biology', parentTopicId: 3, parentTopicName: 'Plant nutrition' }),
    ])
    expect(hits).toHaveLength(2)
    expect(hits[0]).toMatchObject({ mine: true, bookId: 1, chapterId: 3, chapterName: 'Photosynthesis', part: { id: 77, name: 'Photosynthesis' }, partOf: 'Plant nutrition', tone: 'gap', subject: 'Biology' })
    expect(hits[1]).toMatchObject({ mine: false, bookId: 555, chapterId: 900, part: null, from: 'Cambridge IGCSE', subject: 'Biology' })
  })

  it('leaves WAEC and JAMB books out of other curricula', () => {
    const hits = topicHits(BOOKS, 'photosynthesis', [
      m({ kind: 'topic', id: 901, name: 'Photosynthesis', textbookId: 556, textbookName: 'WAEC Biology', curriculumLabel: 'WAEC WASSCE Exam Prep' }),
      m({ kind: 'topic', id: 902, name: 'Photosynthesis', textbookId: 557, textbookName: 'JAMB Biology', curriculumLabel: 'JAMB UTME Exam Prep' }),
    ])
    expect(hits).toHaveLength(0)
  })

  it('puts a match on the paper by itself only where the phrase starts a word', () => {
    const SCI = [book(5, 'Mathematics', 'Mathematics', [ch(50, 'Equations')]), book(6, 'Chemistry', 'Chemistry', [ch(60, 'Rates of reaction')]), book(7, 'Biology', 'Biology', [ch(70, 'The heart')])]
    const auto = (q: string) => autoPick(topicHits(SCI, q, []), q)?.chapterName ?? null
    expect(auto('ions')).toBeNull()
    expect(topicHits(SCI, 'ions', []).map((h) => h.chapterName)).toEqual(['Equations'])
    expect(auto('react')).toBe('Rates of reaction')
    expect(auto('heart')).toBe('The heart')
    expect(auto('art')).toBeNull()
    expect(topicHits(SCI, 'art', []).map((h) => h.chapterName)).toEqual(['The heart'])
    expect(auto('he')).toBeNull()
  })

  it('never lists a chapter twice', () => {
    const hits = topicHits(BOOKS, 'enzymes', [m({ id: 2, name: 'Enzymes', textbookId: 1, textbookName: 'Biology' })])
    expect(hits.map((h) => h.chapterId)).toEqual([2])
  })
})

describe('the paper while a quiz is written', () => {
  it('shows what was sent until the page is idle again', () => {
    const live = { title: 'Photosynthesis', meta: 'from your Biology book' }
    const sent = { title: 'Photosynthesis', meta: 'written from what I know' }
    expect(paperShown(live, sent, 'writing')).toBe(sent)
    expect(paperShown(live, sent, 'ready')).toBe(sent)
    expect(paperShown(live, sent, 'idle')).toBe(live)
    expect(paperShown(live, null, 'writing')).toBe(live)
  })
})

describe('Class work', () => {
  const NOW = new Date('2026-12-08T12:00:00').getTime()
  const row = (id: string, status: string, deadline: string | null, over: Record<string, unknown> = {}) => ({
    status, result_id: status === 'completed' ? `r-${id}` : null, attempt_count: status === 'completed' ? 1 : 0, completed_at: status === 'completed' ? '2026-11-30T10:00:00' : null,
    assignment: { id, title: `Work ${id}`, subject: 'Biology', topics: ['Cells'], question_count: 10, deadline, max_attempts: 1, classroom_name: 'Biology 10A', ...over },
  })

  it('sorts work into open, upcoming and done, soonest first', () => {
    const w = classWork([
      row('a', 'pending', '2026-12-15T09:00:00'),
      row('b', 'pending', '2026-12-10T09:00:00'),
      row('c', 'started', null),
      row('d', 'completed', '2026-12-01T09:00:00'),
      row('e', 'pending', '2026-12-01T09:00:00'),
    ], NOW)
    expect(w.map((x) => [x.id, x.bucket])).toEqual([['c', 'open'], ['e', 'open'], ['b', 'upcoming'], ['a', 'upcoming'], ['d', 'finished']])
    expect(w.find((x) => x.id === 'e')).toMatchObject({ closed: true, canStart: false })
    expect(w.find((x) => x.id === 'c')).toMatchObject({ closed: false, canStart: true, status: 'started' })
    expect(w.find((x) => x.id === 'd')).toMatchObject({ canStart: false, resultId: 'r-d' })
  })

  it('reads topics stored as text, and a title that is a book file', () => {
    const [x] = classWork([row('a', 'pending', null, { topics: '["Cells","Enzymes"]', title: 'biology_student_book.pdf' })], NOW)
    expect(x.topics).toEqual(['Cells', 'Enzymes'])
    expect(x.title).toBe('Biology assignment')
  })

  it('says when work is due', () => {
    expect(dueWords('2026-12-08T18:00:00', NOW)).toBe('today')
    expect(dueWords('2026-12-09T09:00:00', NOW)).toBe('tomorrow')
    expect(dueWords('2026-12-11T09:00:00', NOW)).toBe('Fri 11 Dec')
    expect(dueWords(null, NOW)).toBeNull()
  })
})

describe('a first check on a book', () => {
  const nums = (n: number) => Array.from({ length: n }, (_, i) => i + 1)
  it('spreads five chapters from the first to the last', () => {
    expect(spreadPicks(nums(20))).toEqual([1, 6, 11, 15, 20])
    expect(spreadPicks(nums(6))).toEqual([1, 2, 4, 5, 6])
  })
  it('takes every chapter of a short book, and nothing from an empty one', () => {
    expect(spreadPicks(nums(4))).toEqual([1, 2, 3, 4])
    expect(spreadPicks([])).toEqual([])
  })
})
