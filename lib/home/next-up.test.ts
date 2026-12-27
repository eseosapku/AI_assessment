import { describe, expect, it } from 'vitest'
import type { PlanSession } from '@/lib/study-plan'
import { agoWords, kanaHomeLine, openPracticeItem, pickResume, pickStarters, pickSuggestions, planItem, startItem, waitingFor, type HomeGap, type HomeWork, type RecentQuiz } from './next-up'

const now = new Date('2026-12-08T18:00:00Z')
const H = 3600_000

const paused = {
  assessment: {
    subject: 'NERDC Senior Secondary 1 — Biology',
    topics: ['Plant nutrition'],
    questions: Array.from({ length: 10 }, (_, i) => ({ id: i })),
    estimated_time: 15,
  },
  currentQuestion: 5,
  timeRemaining: 400,
  pausedAt: new Date(now.getTime() - 26 * H).toISOString(),
  selectedAnswers: { 0: 1, 1: 2, 2: 0, 3: 1, 4: 3 },
}
const work = (id: string, title: string, hoursAway: number): HomeWork => ({ id, title, dueAt: new Date(now.getTime() + hoursAway * H).toISOString() })
const gaps: HomeGap[] = [
  { topicId: 11, textbookId: 5, name: 'Transport in animals', subject: 'Biology', art: '/gap-art/transport.v1.svg', score: 30, gapCount: 2 },
  { topicId: 12, textbookId: 5, name: 'Plant nutrition', subject: 'Biology', art: '/gap-art/leaf.v1.svg', score: 20, gapCount: 1 },
  { topicId: 21, textbookId: 7, name: 'Stoichiometry', subject: 'Chemistry', art: null, score: 45, gapCount: 3 },
]
const quiz = (o: Partial<RecentQuiz> & { id: string; topicId: number | null; pct: number }): RecentQuiz => ({
  title: 'A quiz', subject: 'Physics', at: now.getTime() - 24 * H, textbookId: 9, chapter: null, art: null, canRetake: true, isClass: false, ...o,
})

describe('pickResume', () => {
  it('puts a paused quiz before homework that is due soon', () => {
    const r = pickResume({ paused, homework: [work('a1', 'Rates of reaction', 15)], recallDue: 7, gaps, now })
    expect(r?.kind).toBe('paused')
    expect(r?.href).toBe('/assessment')
    expect(r?.title).toBe('Plant nutrition')
    expect(r?.meta).toBe('Biology · practice quiz · paused yesterday')
    expect(r?.lead).toBe('Question 6 of 10')
    expect(r?.rest).toBe('5 questions to go')
    expect(r?.segs).toEqual([true, true, true, true, true, false, false, false, false, false])
    expect(r?.cta).toBe('Continue')
  })

  it('puts homework due within 48 hours before cards and gaps', () => {
    const r = pickResume({ paused: null, homework: [work('a2', 'Moles', 40), work('a1', 'Rates of reaction', 15)], recallDue: 7, gaps, now })
    expect(r?.kind).toBe('homework')
    expect(r?.title).toBe('Rates of reaction')
    expect(r?.href).toBe('/assessment?assignment=a1')
    expect(r?.due).toBe(true)
  })

  it('lets cards due win over homework due in 72 hours', () => {
    const r = pickResume({ paused: null, homework: [work('a2', 'Moles', 72)], recallDue: 7, gaps, now })
    expect(r?.kind).toBe('recall')
    expect(r?.title).toBe('Review 7 cards')
    expect(r?.href).toBe('/recall/review')
  })

  it('never calls overdue homework due soon', () => {
    const r = pickResume({ paused: null, homework: [work('a3', 'Late', -2)], recallDue: 0, gaps: [], now })
    expect(r).toBeNull()
  })

  it('falls back to the lowest gap, opened in Practice', () => {
    const r = pickResume({ paused: null, homework: [], recallDue: 0, gaps, now })
    expect(r?.kind).toBe('gap')
    expect(r?.title).toBe('Plant nutrition')
    expect(r?.href).toBe('/practice?chapter=12&textbook=5')
    expect(r?.art).toBe('/gap-art/leaf.v1.svg')
    expect(r?.topicId).toBe(12)
  })

  it('gives null when there is nothing at all', () => {
    expect(pickResume({ paused: null, homework: [], recallDue: 0, gaps: [], now })).toBeNull()
  })

  it("finds the paused chapter's picture by name", () => {
    const r = pickResume({ paused, homework: [], recallDue: 0, gaps: [], now, chapters: [{ topicId: 12, textbookId: 5, name: 'plant Nutrition', subject: 'Biology', art: '/gap-art/leaf.v1.svg' }] })
    expect(r?.art).toBe('/gap-art/leaf.v1.svg')
  })

  it('counts to go from the answers, not the position, when it has them', () => {
    const skipped = { ...paused, selectedAnswers: { 0: 1, 2: 0 } }
    const r = pickResume({ paused: skipped, homework: [], recallDue: 0, gaps: [], now })
    expect(r?.lead).toBe('Question 6 of 10')
    expect(r?.rest).toBe('8 questions to go')
    expect(r?.segs?.filter(Boolean).length).toBe(2)
  })
})

describe('pickSuggestions', () => {
  const recent = [
    quiz({ id: 'r1', topicId: 31, textbookId: 9, pct: 44, chapter: 'Electrical circuits', title: 'Electrical circuits' }),
    quiz({ id: 'r2', topicId: 13, textbookId: 5, pct: 90, chapter: 'Cells', subject: 'Biology' }),
  ]

  it('practises the lowest recent score again, quizzes the weakest gap and mixes the subject with the most gaps', () => {
    const s = pickSuggestions(recent, gaps)
    expect(s.map((x) => x.kind)).toEqual(['again', 'gap', 'mix'])
    expect(s.map((x) => x.href)).toEqual(['/practice?chapter=31&textbook=9', '/practice?chapter=12&textbook=5', '/practice?mix=Biology'])
    expect(s[0].title).toBe('Practise Electrical circuits again')
    expect(s[0].sub).toBe('Physics · 44% last time')
    expect(s[1].title).toBe('Quiz your gap: Plant nutrition')
    expect(s[2].title).toBe('Mix your Biology gaps')
    expect(s[2].sub).toBe('2 chapters on one paper')
    // On Home "Retake" means sitting the same paper again (Recent quizzes); a suggestion opens a new one.
    expect(s.some((x) => /retake/i.test(x.title))).toBe(false)
  })

  it('never offers more than three', () => {
    const starters = [{ topicId: 1, textbookId: 1, name: 'A', subject: 'Maths', art: null }]
    expect(pickSuggestions(recent, gaps, { starters }).length).toBe(3)
  })

  it('leaves out the chapter the pick-up card already shows', () => {
    const s = pickSuggestions(recent, gaps, { skip: [12] })
    expect(s.find((x) => x.kind === 'gap')?.href).toBe('/practice?chapter=11&textbook=5')
  })

  it('judges a chapter by its latest score', () => {
    const s = pickSuggestions([quiz({ id: 'new', topicId: 31, pct: 90, at: now.getTime() - H }), quiz({ id: 'old', topicId: 31, pct: 10, at: now.getTime() - 50 * H })], [])
    expect(s.find((x) => x.kind === 'again')).toBeUndefined()
  })

  it('does not suggest one chapter twice', () => {
    const s = pickSuggestions([quiz({ id: 'r', topicId: 12, textbookId: 5, pct: 20, chapter: 'Plant nutrition', subject: 'Biology' })], gaps)
    expect(s.map((x) => x.href)).toEqual(['/practice?chapter=12&textbook=5', '/practice?chapter=11&textbook=5', '/practice?mix=Biology'])
  })

  it('leaves class work and quizzes with no chapter out of retakes', () => {
    const s = pickSuggestions([quiz({ id: 'c', topicId: 31, pct: 10, isClass: true }), quiz({ id: 't', topicId: null, pct: 5 })], [])
    expect(s).toEqual([])
  })

  it('mixes only when one book has two gaps', () => {
    const s = pickSuggestions([], [gaps[0], gaps[2]])
    expect(s.map((x) => x.kind)).toEqual(['gap'])
  })

  it('encodes the subject in the mix link', () => {
    const eng: HomeGap[] = [
      { topicId: 1, textbookId: 3, name: 'Essays', subject: 'English Language', art: null, score: 10, gapCount: 1 },
      { topicId: 2, textbookId: 3, name: 'Summary', subject: 'English Language', art: null, score: 20, gapCount: 1 },
    ]
    expect(pickSuggestions([], eng).find((x) => x.kind === 'mix')?.href).toBe('/practice?mix=English%20Language')
  })

  it('fills the rest with chapters to start', () => {
    const starters = [
      { topicId: 41, textbookId: 2, name: 'Cells', subject: 'Biology', art: null },
      { topicId: 51, textbookId: 3, name: 'Stoichiometry', subject: 'Chemistry', art: null },
    ]
    const s = pickSuggestions([], [], { starters, first: true })
    expect(s.map((x) => [x.kind, x.title, x.href])).toEqual([
      ['start', 'Start with Cells', '/practice?chapter=41&textbook=2'],
      ['start', 'Try Stoichiometry', '/practice?chapter=51&textbook=3'],
    ])
  })
})

describe('pickStarters', () => {
  const books = [
    { id: 2, subject: 'Biology', chapters: [{ id: 41, name: 'Cells', art: null }, { id: 42, name: 'Enzymes', art: null }] },
    { id: 3, subject: 'Chemistry', chapters: [{ id: 51, name: 'Stoichiometry', art: '/gap-art/s.v1.svg' }] },
    { id: 4, subject: 'Physics', chapters: [] },
  ]
  it('takes the first untried chapter of each subject, in the order given', () => {
    const s = pickStarters(books, { order: ['chemistry', 'biology', 'physics'], tried: new Set([51]) })
    expect(s.map((x) => x.topicId)).toEqual([41, 42])
  })
})

describe('waitingFor', () => {
  it('says what needs the student and what is only for information', () => {
    const w = waitingFor({ homework: [work('a1', 'Rates of reaction', 15), work('a2', 'Moles', 100)], recallDue: 21, gaps, now, cardSources: ['Electrical circuits', 'Cells', 'Cells', 'Moles'] })
    // Gaps as Gap Maps counts them: 2 + 1 + 3 across three chapters.
    expect(w.map((x) => [x.key, x.n, x.need])).toEqual([['homework', 2, true], ['cards', 21, true], ['gaps', 6, false]])
    expect(w[0].sub).toBe('1 due in the next 2 days')
    expect(w[1].sub).toBe('About 5 min')
    expect(w[1].details).toEqual(['From Electrical circuits', 'From Cells'])
    expect(w[2].sub).toBe('In 3 chapters')
    expect(w[2].details).toEqual(['Plant nutrition', 'Transport in animals'])
  })
  it('says zero plainly', () => {
    const w = waitingFor({ homework: [], recallDue: 0, gaps: [], now, cardSources: ['Cells'] })
    expect(w.map((x) => x.sub)).toEqual(['Nothing set right now', 'All caught up', 'None found yet'])
    expect(w[1].details).toEqual([])
  })
})

describe('agoWords', () => {
  it('reads like a person would say it', () => {
    const at = (h: number) => now.getTime() - h * H
    expect(agoWords(at(1), now)).toBe('today')
    expect(agoWords(at(24), now)).toBe('yesterday')
    expect(agoWords(at(24 * 5), now)).toBe('5 days ago')
    expect(agoWords(at(24 * 8), now)).toBe('1 week ago')
    expect(agoWords(at(24 * 20), now)).toBe('2 weeks ago')
  })
})

describe('kanaHomeLine', () => {
  const text = (l: ReturnType<typeof kanaHomeLine>) => l.line.map((p) => (typeof p === 'string' ? p : `*${p.b}*`)).join('')
  it('matches the big card', () => {
    const p = pickResume({ paused, homework: [], recallDue: 0, gaps: [], now })
    expect(text(kanaHomeLine(p, { firstName: 'Amara' }))).toBe('You’re partway through *Plant nutrition*. 5 questions to go.')
    const r = pickResume({ paused: null, homework: [], recallDue: 21, gaps: [], now })
    expect(text(kanaHomeLine(r, { firstName: 'Amara', cards: 21 }))).toBe('*21 cards* are ready. About 5 minutes.')
    const h = pickResume({ paused: null, homework: [work('a1', 'Rates of reaction', 15), work('a2', 'Moles', 30)], recallDue: 0, gaps: [], now })
    expect(text(kanaHomeLine(h, { firstName: 'Amara', soonCount: 2 }))).toMatch(/^Busy week! \*Rates of reaction\* is due /)
  })
  it('welcomes a new student', () => {
    const s = startItem({ topicId: 41, textbookId: 2, name: 'Cells', subject: 'Biology', art: null }, true)
    expect(kanaHomeLine(s, { firstName: 'Amara' }).pose).toBe('wave')
    expect(text(kanaHomeLine(null, { firstName: 'Amara' }))).toBe('Hi Amara, I’m Kana! *One short quiz* and I’ll find your gaps.')
    expect(kanaHomeLine(openPracticeItem(true), { firstName: 'Amara', first: true }).pose).toBe('wave')
    expect(kanaHomeLine(openPracticeItem(false), { firstName: 'Amara' }).pose).toBe('happy')
  })
})

describe('the card when nothing is waiting', () => {
  it('starts a new student on a chapter, opened in Practice', () => {
    const s = startItem({ topicId: 41, textbookId: 2, name: 'Cells', subject: 'Biology', art: null }, true)
    expect([s.kind, s.kicker, s.cta, s.href]).toEqual(['first', 'Your first quiz', 'Start', '/practice?chapter=41&textbook=2'])
  })
  it('opens Practice when there is no chapter to offer', () => {
    expect(openPracticeItem(false).href).toBe('/practice')
  })
})

describe('Home with a study plan', () => {
  const session: PlanSession = {
    key: 'k', day: '2026-12-08', kind: 'fix', title: 'Plant nutrition', subject: 'Biology', art: null, topicId: 12, textbookId: 5,
    what: 'Lesson, then a quiz', why: '20% last time', href: '/studylab/gap-map?chapter=12',
  }
  const said = (o: Parameters<typeof kanaHomeLine>[1], day = '2026-12-08') =>
    kanaHomeLine(planItem({ ...session, day }, '2026-12-08'), o).line.map((p) => (typeof p === 'string' ? p : p.b)).join('')

  it('leads with today’s session, and says so when the next one is another day', () => {
    expect(planItem(session, '2026-12-08')).toMatchObject({ kicker: 'Today on your plan', cta: 'Start', href: session.href, topicId: 12 })
    expect(planItem({ ...session, day: '2026-12-09' }, '2026-12-08')).toMatchObject({ kicker: 'Tomorrow on your plan', cta: 'Do it now' })
  })
  it('counts down to the exams only when there is a date ahead', () => {
    expect(said({ firstName: 'Amara', daysToExam: 1 })).toBe('Plant nutrition is next. 1 day to your exams.')
    expect(said({ firstName: 'Amara', daysToExam: null })).toBe('Plant nutrition is next.')
    expect(said({ firstName: 'Amara', doneToday: true, daysToExam: 40 }, '2026-12-09')).toBe('Done for today. 40 days to your exams.')
  })
})
