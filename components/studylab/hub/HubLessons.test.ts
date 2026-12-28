import { describe, it, expect, vi } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import type { HubLesson } from '@/lib/studylab/hubLessons'
import type { PersonaSnapshot, WeakArea } from '@/lib/studylab/persona'
import { HubAsk } from './HubAsk'
import { HubList, HubSwitches, type HubLists } from './HubLessons'
import type { HubPanel } from './hubModel'

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }))

const steps = (n: number) => Array.from({ length: n }, (_, i) => ({ title: `Stage ${i + 1}`, status: 'pending' as const }))
const lesson = (over: Partial<HubLesson> = {}): HubLesson => ({
  id: 'a', title: 'Fractions', subject: 'Mathematics', origin: 'scratch', current_step: 0,
  status: 'active', created_at: '2026-11-20T10:00:00', updated_at: '2026-11-20T10:00:00', ...over,
})
const area = (over: Partial<WeakArea> = {}): WeakArea => ({
  kind: 'subtopic', label: 'Enzymes', subjectName: 'BIOLOGY', status: 'gap', accuracy: 30,
  textbook_id: 7, topic_id: 11, subtopic_id: 42, last_assessed: null, ...over,
})
const persona = (over: Partial<PersonaSnapshot> = {}): PersonaSnapshot => ({
  hasHistory: true, weekQuizzes: 1, weekAvg: 50, weakAreas: [], headline: '', subline: '',
  summary: { gaps: 0, developing: 0, mastered: 0, subjects: 1 }, ...over,
})
const NOW = new Date(2026, 10, 28, 15, 0)

const data = (over: Partial<HubLists> = {}): HubLists => ({
  lessons: [], lessonsLoading: false, lessonsFailed: false, retryLessons: vi.fn(),
  persona: null, personaLoading: false, personaFailed: false, retryPersona: vi.fn(),
  notes: [], notesLoading: false, notesFailed: false, retryNotes: vi.fn(),
  newStudent: false, demoSeen: true, ...over,
})
const list = (panel: HubPanel, over: Partial<HubLists> = {}) =>
  renderToStaticMarkup(createElement(HubList, {
    panel, data: data(over), now: NOW, onClose: vi.fn(), onPickGap: vi.fn(), onOpen: vi.fn(), onAsk: vi.fn(),
  }))
const rows = (html: string) => html.split('<button type="button" class="').filter((b) => b.includes('ss-lesson')).length

describe('the box', () => {
  const ask = () => renderToStaticMarkup(createElement(HubAsk, { userId: 'u', seedSubject: '', fill: null, onCreated: vi.fn() }))

  it('reads "Teach me about" and keeps what the product tour points at', () => {
    const html = ask()
    expect(html).toContain('Teach me about')
    expect(html).toContain('data-tour="learnspace-new"')
    expect(html).toContain('data-tour="learnspace-homework"')
  })
  it('Start does nothing until there is something to learn about', () => {
    expect(ask()).toMatch(/aria-disabled="true"[^>]*>.*Start/)
  })
  it('keeps notes to learn from apart from homework, each with every way to bring it', () => {
    const [notes, homework] = ask().split('data-tour="learnspace-homework"')
    expect(notes).toContain('data-tour="learnspace-notes"')
    expect(notes).toContain('Learn from your notes')
    expect(notes).toContain('.pptx')
    expect(notes).toContain('Paste your notes')
    expect(homework).toContain('Get help with homework')
    expect(homework).toContain('capture="environment"')
    expect(homework).toContain('application/pdf')
    expect(homework).toContain('Paste your homework')
  })
})

describe('Your notes', () => {
  const file = (over = {}) => ({
    id: 'd1', title: 'Cell structure', kind: 'slides' as const, word: 'slide' as const, subject: 'Biology', pageCount: 12, pagesRead: 12, createdAt: '', done: 0,
    sections: [1, 2, 3].map((n) => ({ id: `p${n}`, title: `Part ${n}`, about: '', points: [], from: n, to: n })), ...over,
  })
  it('lists each file with how much of it is done, and opens its outline', () => {
    const html = list('notes', { notes: [file(), file({ id: 'd2', done: 2 }), file({ id: 'd3', done: 3 })] })
    expect(html).toContain('href="/studylab/notes/d1"')
    expect(html).toContain('3 parts')
    expect(html).toContain('2 of 3 parts')
    expect(html).toContain('Finished')
  })
  it('says what to do when there are none', () => {
    expect(list('notes')).toContain('Add your slides')
  })
  it('marks a lesson made from them', () => {
    expect(list('continue', { lessons: [lesson({ origin: 'document' })] })).toContain('Your notes')
  })
})

describe('the switches', () => {
  const sw = (panel: HubPanel | null, counts = {}) => renderToStaticMarkup(createElement(HubSwitches, { panel, counts, onToggle: vi.fn() }))

  it('are From your gaps, Continue and History, and the tour can find them', () => {
    const html = sw(null)
    expect(html).toContain('From your gaps')
    expect(html).toContain('Continue')
    expect(html).toContain('History')
    expect(html).toContain('data-tour="learnspace-list"')
  })
  it('show a count only where there is one', () => {
    const html = sw(null, { gaps: 5, continue: 0 })
    expect(html).toContain('aria-label="5 items"')
    expect(html.match(/items"/g)).toHaveLength(1)
  })
  it('only the open one is pressed', () => {
    expect(sw('continue').match(/aria-pressed="true"/g)).toHaveLength(1)
  })
})

describe('From your gaps', () => {
  it('lists each gap with its subject in plain case, and says gap or shaky', () => {
    const html = list('gaps', { persona: persona({ weakAreas: [area(), area({ label: 'Moles', topic_id: 12, subjectName: 'Chemistry', status: 'developing' })], summary: { gaps: 1, developing: 1, mastered: 0, subjects: 2 } }) })
    expect(html).toContain('Enzymes')
    expect(html).toContain('Biology')
    expect(html).not.toContain('BIOLOGY')
    expect(html).toContain('>Gap<')
    expect(html).toContain('>Shaky<')
    expect(html).toContain('1 to close, 1 developing')
    expect(html).not.toMatch(/broken/i)
  })
  it('always leads on to the Gap Maps', () => {
    expect(list('gaps', { persona: null })).toContain('href="/studylab/gap-map"')
  })
  it('a student with no quizzes is told how gaps arrive', () => {
    expect(list('gaps', { persona: persona({ hasHistory: false }) })).toContain('No gaps yet. Take a quiz')
  })
  it('a failed load says so and offers to try again, rather than looking empty', () => {
    const html = list('gaps', { personaFailed: true })
    expect(html).toContain('Couldn’t load your gaps')
    expect(html).toContain('Try again')
  })
})

describe('Continue', () => {
  const underway = lesson({ id: 'u', title: 'Expanding brackets', phase: 'teaching', step_index: 2, steps: steps(6) })
  const finished = lesson({ id: 'f', title: 'A finished one', status: 'completed' })

  it('lists only unfinished lessons, saying which step of how many', () => {
    const html = list('continue', { lessons: [finished, underway, lesson({ id: 'n', title: 'Not begun' })] })
    expect(html).toContain('Step 3 of 6')
    expect(html).toContain('Not started')
    expect(html).not.toContain('A finished one')
  })
  it('a homework lesson counts questions and says it is homework', () => {
    const html = list('continue', { lessons: [lesson({ origin: 'homework', subject: null, step_index: 0, steps: steps(3) })] })
    expect(html).toContain('Question 1 of 3')
    expect(html).toContain('Homework')
  })
  it('shows ten, and offers the rest', () => {
    const many = Array.from({ length: 25 }, (_, i) => lesson({ id: `l${i}`, current_step: 1 }))
    const html = list('continue', { lessons: many })
    expect(rows(html)).toBe(10)
    expect(html).toContain('Showing 10 of 25')
    expect(html).toContain('Show more')
  })
  it('a new student gets topics to try, and is told Kana shows them around until the tour is seen', () => {
    const html = list('continue', { newStudent: true, demoSeen: false })
    expect(html).toContain('Topics to try')
    expect(html).toContain('Why leaves are green')
    expect(html).toContain('Kana shows you around in your first lesson')
    expect(list('continue', { newStudent: true, demoSeen: true })).not.toContain('shows you around')
  })
  it('a failed load is not an empty account', () => {
    const html = list('continue', { lessonsFailed: true })
    expect(html).toContain('Couldn’t load your lessons')
    expect(html).not.toContain('Nothing in progress')
  })
})

describe('History', () => {
  it('holds every lesson, newest first, under day headings, finished ones marked', () => {
    const html = list('history', {
      lessons: [
        lesson({ id: 'old', title: 'Old one', status: 'completed', updated_at: '2026-10-03T10:00:00' }),
        lesson({ id: 'today', title: 'Today one', updated_at: '2026-11-28T09:00:00' }),
      ],
    })
    expect(html.indexOf('Today one')).toBeLessThan(html.indexOf('Old one'))
    expect(html).toContain('>Today<')
    expect(html).toContain('>October<')
    expect(html).toContain('Finished')
    expect(html).toContain('Oct 3')
  })
  it('offers a search once the list is long', () => {
    const few = Array.from({ length: 5 }, (_, i) => lesson({ id: `f${i}` }))
    const many = Array.from({ length: 13 }, (_, i) => lesson({ id: `m${i}` }))
    expect(list('history', { lessons: few })).not.toContain('Find a lesson')
    expect(list('history', { lessons: many })).toContain('Find a lesson')
  })
  it('an empty history says what will appear there', () => {
    expect(list('history')).toContain('Your past lessons will show up here')
  })
})
