import { describe, expect, it } from 'vitest'
import type { RackChapter, RackTray } from '@/lib/studylab/rack'
import type { PracticeBook } from '@/app/api/practice/catalog/route'
import { mergeStates } from './usePracticeCatalog'

function rackChapter(over: Partial<RackChapter> & { topicId: number; textbookId: number }): RackChapter {
  return {
    name: `Chapter ${over.topicId}`,
    bookName: 'Biology',
    order: 0,
    curriculumSlug: 'cambridge',
    art: null,
    hasSections: false,
    sections: [],
    wholeChapter: null,
    state: 'none',
    gapCount: 0,
    triedCount: 0,
    ...over,
  }
}

function tray(chapters: RackChapter[]): RackTray {
  return { key: 'biology|', subject: 'Biology', level: null, chapters, squares: [], gapCount: 0, triedCount: 0, totalCount: 0 }
}

const BOOKS: PracticeBook[] = [
  {
    id: 1,
    subject: 'Biology',
    title: 'Biology',
    chapters: [
      { id: 101, number: null, name: 'Cells', art: '/gap-art/life-cells.v1.svg' },
      { id: 102, number: null, name: 'Enzymes', art: null },
      { id: 103, number: null, name: 'Plant nutrition', art: null },
      { id: 104, number: null, name: 'Human nutrition', art: null },
    ],
  },
  { id: 2, subject: 'Chemistry', title: 'Chemistry Workbook', chapters: [{ id: 201, number: 1, name: 'States of matter', art: null }] },
]

describe('mergeStates', () => {
  it('gives a chapter with a gap the Gap label and gap:true', () => {
    const trays = [tray([rackChapter({ topicId: 103, textbookId: 1, state: 'gap', gapCount: 1, triedCount: 1 })])]
    const out = mergeStates(BOOKS, trays)
    const ch = out[0].chapters.find((c) => c.id === 103)!
    expect(ch.label?.tone).toBe('gap')
    expect(ch.label?.text).toBe('Gap')
    expect(ch.gap).toBe(true)
  })

  it('leaves an untested chapter with no label and gap:false', () => {
    const trays = [tray([rackChapter({ topicId: 103, textbookId: 1, state: 'gap', gapCount: 1 })])]
    const ch = mergeStates(BOOKS, trays)[0].chapters.find((c) => c.id === 101)!
    expect(ch.label).toBeNull()
    expect(ch.gap).toBe(false)
  })

  it('labels shaky, solid and fixed chapters without calling them gaps', () => {
    const trays = [
      tray([
        rackChapter({ topicId: 101, textbookId: 1, state: 'shaky', triedCount: 1 }),
        rackChapter({ topicId: 102, textbookId: 1, state: 'solid', triedCount: 1 }),
        rackChapter({ topicId: 104, textbookId: 1, state: 'gold', triedCount: 1 }),
      ]),
    ]
    const chs = mergeStates(BOOKS, trays)[0].chapters
    expect(chs.map((c) => [c.id, c.label?.tone ?? null, c.gap])).toEqual([
      [101, 'shaky', false],
      [102, 'solid', false],
      [103, null, false],
      [104, 'fixed', false],
    ])
  })

  it('matches by topic id across every tray and book, and keeps order and fields', () => {
    const trays = [
      tray([rackChapter({ topicId: 101, textbookId: 1, state: 'none' })]),
      { ...tray([rackChapter({ topicId: 201, textbookId: 2, bookName: 'Chemistry', state: 'gap', gapCount: 2, hasSections: true })]), key: 'chemistry|' },
    ]
    const out = mergeStates(BOOKS, trays)
    expect(out.map((b) => b.id)).toEqual([1, 2])
    expect(out[0].chapters.map((c) => c.id)).toEqual([101, 102, 103, 104])
    expect(out[0].chapters[0]).toMatchObject({ id: 101, name: 'Cells', art: '/gap-art/life-cells.v1.svg', label: null, gap: false })
    expect(out[1].chapters[0]).toMatchObject({ id: 201, gap: true, label: { text: '2 gaps', tone: 'gap' } })
  })

  it('ignores a typed topic (negative id) and copes with no results at all', () => {
    const own = rackChapter({ topicId: -5, textbookId: 0, state: 'gap', ownTopic: true })
    const out = mergeStates(BOOKS, [tray([own])])
    expect(out.flatMap((b) => b.chapters).every((c) => c.label === null && !c.gap)).toBe(true)
    expect(mergeStates(BOOKS, []).flatMap((b) => b.chapters).every((c) => c.label === null)).toBe(true)
    expect(mergeStates([], [])).toEqual([])
  })
})
