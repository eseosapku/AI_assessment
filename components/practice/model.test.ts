import { describe, expect, it } from 'vitest'
import type { CatalogBook, CatalogChapter } from '@/lib/hooks/usePracticeCatalog'
import { DEFAULT_SETTINGS, type PaperLine } from '@/lib/practice/paper'
import {
  bookChipLabel, bookLabel, findChapters, gapsFirst, kanaLine, mixBook, mixPicks, paperMeta, settingsWords,
  subjectGroup, subjectsOf, summarise, topSubjects,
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
})
