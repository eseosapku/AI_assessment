import { describe, it, expect } from 'vitest'
import { buildRack } from '@/lib/studylab/rack'
import {
  averageOf,
  barsOf,
  dayOf,
  fmtDay,
  groupByMonth,
  needsOf,
  nextStepOf,
  ofType,
  paperTitle,
  pickSubject,
  searchPapers,
  segmentsOf,
  sheetOf,
  sortPapers,
  spanLabel,
  statsOf,
  strongByQuizzesAt,
  subjectName,
  subjectsOf,
  toPaper,
  toPapers,
  topicsOf,
  weekLabel,
  weekStartOf,
  weeksOf,
  windowOf,
  type Paper,
  type PaperRow,
} from './model'

/** A local-noon timestamp for a calendar date, so the day never depends on the machine's zone. */
const at = (iso: string) => new Date(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10), 12).toISOString()
const D = (iso: string) => dayOf(new Date(at(iso)))
const TODAY = D('2026-11-24') // a Tuesday

let n = 0
const row = (iso: string, subject: string, percentage: number, extra: Partial<PaperRow> = {}): PaperRow => ({
  id: `r${++n}`,
  createdAt: at(iso),
  percentage,
  subject,
  ...extra,
})
const P = (iso: string, subject: string, pct: number, extra: Partial<PaperRow> = {}) => toPaper(row(iso, subject, pct, extra)) as Paper

const PHYS = 'NERDC Senior Secondary 1 — Physics'
const BIO = 'Cambridge IGCSE™ Biology Coursebook'

describe('papers', () => {
  it('names a subject the way Gap Maps names a book', () => {
    expect(subjectName(PHYS)).toBe('Physics')
    expect(subjectName(BIO)).toBe('Biology')
    expect(subjectName('Physics')).toBe('Physics')
    expect(subjectName('  ')).toBe('Other')
  })

  it('titles a paper by assignment, then chapters, then subject', () => {
    expect(paperTitle({ assignmentTitle: 'Week 3 test', topics: ['Cells'], subject: BIO })).toBe('Week 3 test')
    expect(paperTitle({ topics: ['Chapter 2: Cells'], subject: BIO })).toBe('Cells')
    expect(paperTitle({ topics: ['Cells', 'Enzymes'], subject: BIO })).toBe('Cells and Enzymes')
    expect(paperTitle({ topics: ['Cells', 'Enzymes', 'Diet', 'Blood'], subject: BIO })).toBe('Cells, Enzymes and 2 more')
    expect(paperTitle({ topics: [], subject: PHYS })).toBe('Physics quiz')
  })

  it('keeps an attempt the proctor ended, but out of the average', () => {
    const a = P('2026-11-20', PHYS, 0, { autoSubmitted: true })
    const b = P('2026-11-21', PHYS, 60, { unanswered: true })
    const c = P('2026-11-22', PHYS, 80)
    expect(a.counts).toBe(false)
    expect(a.excludedReason).toMatch(/Ended early/)
    expect(b.excludedReason).toMatch(/No answers/)
    expect(averageOf([a, b, c])).toBe(80)
    expect(averageOf([a, b])).toBeNull()
  })

  it('drops a row with no date and sorts newest first', () => {
    const ps = toPapers([row('2026-11-01', PHYS, 50), { ...row('2026-11-02', PHYS, 50), createdAt: null }, row('2026-11-03', PHYS, 70)])
    expect(ps.map((p) => p.pct)).toEqual([70, 50])
  })

  it('clamps and rounds the score, and grades it on the shared scale', () => {
    const p = P('2026-11-20', PHYS, 89.6)
    expect(p.pct).toBe(90)
    expect(p.grade).toBe('A+')
    expect(P('2026-11-20', PHYS, 140).pct).toBe(100)
    expect(P('2026-11-20', PHYS, 49).grade).toBe('D')
  })
})

describe('subjects', () => {
  const ps = [P('2026-11-01', PHYS, 50), P('2026-11-02', BIO, 50), P('2026-11-03', PHYS, 50), P('2026-11-20', 'Chemistry', 50)]
  it('lists the most-tested subject first, then the latest', () => {
    expect(subjectsOf(ps).map((s) => [s.name, s.count])).toEqual([['Physics', 2], ['Chemistry', 1], ['Biology', 1]])
  })
  it('opens on the subject asked for, else the latest paper’s', () => {
    expect(pickSubject(ps, 'Biology')).toBe('Biology')
    expect(pickSubject(ps, 'History')).toBe('Chemistry')
    expect(pickSubject([], null)).toBeNull()
  })
})

describe('weeks and windows', () => {
  it('starts a week on Monday', () => {
    expect(fmtDay(weekStartOf(TODAY))).toBe('23 Nov')
    expect(fmtDay(weekStartOf(D('2026-11-29')))).toBe('23 Nov') // Sunday
    expect(fmtDay(weekStartOf(D('2026-11-30')))).toBe('30 Nov') // Monday
  })
  it('labels a week inside a month and across two', () => {
    expect(weekLabel(D('2026-11-23'))).toBe('23 – 29 Nov')
    expect(weekLabel(D('2026-11-30'))).toBe('30 Nov – 6 Dec')
  })
  it('ends every window today and puts the one before right behind it', () => {
    expect(windowOf('week', TODAY)).toEqual({ a: TODAY - 6, b: TODAY, pa: TODAY - 13, pb: TODAY - 7 })
    expect(windowOf('month', TODAY).a).toBe(TODAY - 27)
    expect(windowOf('term', TODAY).pb).toBe(TODAY - 84)
  })
  it('counts days by the calendar, across a clock change', () => {
    expect(D('2026-03-30') - D('2026-03-28')).toBe(2)
    expect(D('2026-10-26') - D('2026-10-24')).toBe(2)
  })
})

describe('stats', () => {
  const ps = [
    P('2026-09-01', PHYS, 40), // before both windows
    P('2026-10-20', PHYS, 50), // last month
    P('2026-10-26', PHYS, 70), // last month
    P('2026-11-10', PHYS, 80), // this month
    P('2026-11-20', PHYS, 90), // this month
    P('2026-11-21', PHYS, 0, { autoSubmitted: true }), // this month, not counted
    P('2026-11-22', BIO, 10), // another subject
  ]
  it('averages this window against the one before, counting only real attempts', () => {
    const s = statsOf(ps, 'Physics', [], 'month', TODAY)
    expect(s.average).toBe(85)
    expect(s.averageChange).toEqual({ kind: 'delta', value: 25, unit: '%', vs: 'last month' })
    expect(s.taken).toBe(3)
    expect(s.takenChange).toEqual({ kind: 'delta', value: 1, unit: '', vs: 'last month' })
  })
  it('says why there is no change to show', () => {
    expect(statsOf([], 'Physics', [], 'month', TODAY).averageChange).toEqual({ kind: 'note', text: 'No quizzes yet' })
    const one = [P('2026-11-20', PHYS, 60)]
    expect(statsOf(one, 'Physics', [], 'month', TODAY).averageChange).toEqual({ kind: 'note', text: 'Your first quiz' })
    expect(statsOf(one, 'Physics', [], 'month', TODAY).takenChange).toEqual({ kind: 'note', text: 'Your first one' })
    const old = [P('2026-08-01', PHYS, 60)]
    const s = statsOf(old, 'Physics', [], 'week', TODAY)
    expect(s.average).toBeNull()
    expect(s.averageChange).toEqual({ kind: 'note', text: 'None in the last 7 days' })
  })
  it('has no topic count for a subject with no chapters', () => {
    const s = statsOf(ps, 'Physics', [], 'month', TODAY)
    expect(s.strong).toBeNull()
    expect(s.strongChange).toEqual({ kind: 'note', text: 'Not linked to topics' })
  })
})

// Two chapters of a Physics book in the Gap Map's shape.
const physicsBook = {
  id: 359,
  name: PHYS,
  topics: [
    { id: 3714, name: 'Mechanics', score: 90, lowest: 40, attempts: 20, subtopics: [] },
    { id: 3715, name: 'Waves and optics', score: 20, lowest: 20, attempts: 20, subtopics: [] },
    { id: 3716, name: 'Electricity', score: 60, lowest: 60, attempts: 10, subtopics: [] },
    {
      id: 3717,
      name: 'Chapter 4: Heat',
      subtopics: [
        { id: 1, name: 'Expansion', score: 45, lowest: 45, attempts: 4 },
        { id: 2, name: 'Conduction', score: 30, lowest: 30, attempts: 4 },
        { id: 3, name: 'Radiation', score: null },
      ],
    },
    { id: 3718, name: 'Atoms', subtopics: [] },
  ],
}
const trays = buildRack([physicsBook])

describe('topics', () => {
  const topics = topicsOf(trays, 'Physics')
  it('reads the chapters of every book on the subject, in book order', () => {
    expect(topics.map((t) => [t.name, t.level, t.score])).toEqual([
      ['Mechanics', 'strong', 90], // a gap closed counts as strong
      ['Waves and optics', 'weak', 20],
      ['Electricity', 'mid', 60],
      ['Heat', 'weak', 30], // the lowest gap section decides the score
      ['Atoms', 'none', null],
    ])
    expect(topicsOf(trays, 'Biology')).toEqual([])
    expect(topicsOf(null, 'Physics')).toEqual([])
  })
  it('opens Practise on the weakest section when the chapter has sections', () => {
    expect(topics.find((t) => t.name === 'Heat')?.href).toBe('/studylab/gap-map?chapter=3717&section=2')
    expect(topics.find((t) => t.name === 'Waves and optics')?.href).toBe('/studylab/gap-map?chapter=3715')
  })
  it('lists the weakest first, then getting there', () => {
    const nw = needsOf(topics)
    expect(nw.list.map((t) => t.name)).toEqual(['Waves and optics', 'Heat', 'Electricity'])
    expect(nw.startHere).toBe(false)
  })
  it('offers untried topics to start with when nothing is tried', () => {
    const fresh = topicsOf(buildRack([{ id: 1, name: PHYS, topics: [{ id: 2, name: 'A', subtopics: [] }, { id: 3, name: 'B', subtopics: [] }] }]), 'Physics')
    const nw = needsOf(fresh)
    expect(nw.startHere).toBe(true)
    expect(nw.list.map((t) => t.name)).toEqual(['A', 'B'])
  })
  it('says the rest are strong only when some are', () => {
    const t = topicsOf(buildRack([{ id: 1, name: PHYS, topics: [{ id: 2, name: 'A', score: 90, lowest: 90, attempts: 5, subtopics: [] }, { id: 3, name: 'B', score: 30, lowest: 30, attempts: 5, subtopics: [] }] }]), 'Physics')
    expect(needsOf(t).restStrong).toBe(true)
    expect(needsOf(t.filter((x) => x.name === 'B')).restStrong).toBe(false)
  })
  it('steps strength in fifths', () => {
    expect([null, 0, 20, 49, 61, 100].map(segmentsOf)).toEqual([0, 1, 1, 2, 3, 5])
  })
  it('counts topics strong from quiz scores as of a day, for the change only', () => {
    const ps = [
      P('2026-10-01', PHYS, 85, { topicIds: [3714] }),
      P('2026-11-01', PHYS, 30, { topicIds: [3714] }), // later and weak: no longer strong
      P('2026-10-05', PHYS, 95, { topicIds: [3716, 9999] }), // 9999 is not this subject's
      P('2026-10-06', PHYS, 99, { topicIds: [3715], autoSubmitted: true }), // not counted
    ]
    const ids = new Set(topics.map((t) => t.id))
    expect(strongByQuizzesAt(ps, ids, D('2026-10-20'))).toBe(2)
    expect(strongByQuizzesAt(ps, ids, D('2026-11-02'))).toBe(1)
  })
  it('shows topics strong out of the chapters, with the change since the window before', () => {
    const ps = [P('2026-10-01', PHYS, 85, { topicIds: [3716] }), P('2026-11-20', PHYS, 90, { topicIds: [3714] })]
    const s = statsOf(ps, 'Physics', topics, 'month', TODAY)
    expect([s.strong, s.topicCount]).toEqual([1, 5])
    expect(s.strongChange).toEqual({ kind: 'delta', value: 0, unit: '', vs: 'last month' })
    const fresh = statsOf([P('2026-11-20', PHYS, 90)], 'Physics', topics, 'month', TODAY)
    expect(fresh.strongChange).toEqual({ kind: 'note', text: '4 of 5 tried' })
  })
})

describe('the next step', () => {
  const topics = topicsOf(trays, 'Physics')
  const two = [P('2026-11-01', PHYS, 20), P('2026-11-20', PHYS, 90)]
  it('sends a student to the weakest topic’s gaps', () => {
    const s = nextStepOf(two, 'Physics', topics)
    expect(s.button).toBe('Fix my gaps')
    expect(s.href).toBe('/studylab/gap-map?chapter=3715')
    expect(s.parts.map((x) => x.text).join('')).toBe('Waves and optics is your weakest Physics topic. Fix its gaps first.')
    expect(s.parts[0].bold).toBe(true)
  })
  it('cheers a first quiz', () => {
    const s = nextStepOf([two[0]], 'Physics', topics)
    expect(s.firstQuiz).toBe(true)
    expect(s.parts.map((x) => x.text).join('')).toBe('Good start. Fix the gaps in Waves and optics, then try another topic.')
  })
  it('sends a student with nothing weak, or nothing yet, to take a quiz', () => {
    const strongOnly = topicsOf(buildRack([{ id: 1, name: 'Mathematics', topics: [{ id: 2, name: 'Algebra', score: 90, lowest: 90, attempts: 5, subtopics: [] }] }]), 'Mathematics')
    const s = nextStepOf([P('2026-11-01', 'Mathematics', 90), P('2026-11-02', 'Mathematics', 90)], 'Mathematics', strongOnly)
    expect(s).toMatchObject({ button: 'Take a quiz', href: '/practice' })
    expect(s.parts[0].text).toBe('Every Maths topic you’ve tried is strong. Try a new topic next.')
    expect(nextStepOf([], 'Chemistry', []).parts[0].text).toBe('No Chemistry yet. Take a short quiz to see where you stand.')
    expect(nextStepOf([P('2026-11-01', 'Physics', 50, { fromAssignment: true })], 'Physics', []).button).toBe('Take a quiz')
  })
})

describe('the chart', () => {
  const ps = [P('2026-11-24', PHYS, 60), P('2026-11-24', PHYS, 80), P('2026-11-19', PHYS, 40), P('2026-11-02', PHYS, 70), P('2026-11-23', BIO, 5)]
  it('has a bar a day for a week, ending today', () => {
    const bars = barsOf(ps, 'Physics', 'week', TODAY)
    expect(bars.map((b) => b.label)).toEqual(['Wed', 'Thu', 'Fri', 'Sat', 'Sun', 'Mon', 'Today'])
    expect(bars.map((b) => b.value)).toEqual([null, 40, null, null, null, null, 70])
    expect(bars[6].n).toBe(2)
  })
  it('has a bar a week for a month and a term', () => {
    const month = barsOf(ps, 'Physics', 'month', TODAY)
    expect(month.map((b) => b.label)).toEqual(['28 Oct', '4 Nov', '11 Nov', 'This week'])
    expect(month.map((b) => b.value)).toEqual([70, null, null, 60]) // the last bar is the last seven days
    expect(barsOf(ps, 'Physics', 'term', TODAY)).toHaveLength(12)
  })
})

describe('your papers', () => {
  const ps = [
    P('2026-11-24', BIO, 84, { topics: ['Plant nutrition'] }),
    P('2026-10-20', PHYS, 40, { topics: ['Forces and motion'], fromAssignment: true, assignmentTitle: null }),
    P('2025-12-01', PHYS, 55, { topics: ['Light'] }),
  ]
  it('searches by topic, subject, type, date and month', () => {
    expect(searchPapers(ps, 'plant').map((p) => p.title)).toEqual(['Plant nutrition'])
    expect(searchPapers(ps, 'physics').length).toBe(2)
    expect(searchPapers(ps, 'class').map((p) => p.title)).toEqual(['Forces and motion'])
    expect(searchPapers(ps, '24 nov').length).toBe(1)
    expect(searchPapers(ps, 'october').length).toBe(1)
    expect(searchPapers(ps, '  ').length).toBe(3)
    expect(searchPapers(ps, 'physics light').map((p) => p.title)).toEqual(['Light'])
  })
  it('sorts newest or oldest first', () => {
    expect(sortPapers(ps, 'old').map((p) => p.title)).toEqual(['Light', 'Forces and motion', 'Plant nutrition'])
    expect(sortPapers(ps, 'new')[0].title).toBe('Plant nutrition')
  })
  it('groups by month, with the year only when it is not this one', () => {
    expect(groupByMonth(sortPapers(ps, 'new'), TODAY).map((g) => [g.name, g.papers.length])).toEqual([
      ['November', 1],
      ['October', 1],
      ['December 2025', 1],
    ])
  })
})

describe('report card', () => {
  const ps = [
    P('2026-09-08', BIO, 40),
    P('2026-09-09', PHYS, 70, { fromAssignment: true }),
    P('2026-11-23', BIO, 50),
    P('2026-11-24', PHYS, 90),
    P('2026-11-25', PHYS, 0, { autoSubmitted: true }),
  ]
  it('filters by type', () => {
    expect(ofType(ps, 'quiz').length).toBe(4)
    expect(ofType(ps, 'class').length).toBe(1)
    expect(ofType(ps, 'all').length).toBe(5)
  })
  it('groups weeks newest first, or oldest first throughout', () => {
    const w = weeksOf(ps, 'new')
    expect(w.map((x) => x.label)).toEqual(['23 – 29 Nov', '7 – 13 Sep'])
    expect(w[0].papers.map((p) => p.pct)).toEqual([0, 90, 50])
    const o = weeksOf(ps, 'old')
    expect(o.map((x) => x.label)).toEqual(['7 – 13 Sep', '23 – 29 Nov'])
    expect(o[1].papers.map((p) => p.pct)).toEqual([50, 90, 0])
  })
  it('sums up the card: average, grade, trend, subjects weakest first', () => {
    const s = sheetOf(ps, { firstName: 'Kana', gender: 'female' })!
    expect(s.count).toBe(5)
    expect(s.average).toBe(63) // (40 + 70 + 50 + 90) / 4, the auto-submit left out
    expect(s.grade).toBe('B')
    expect(s.trend).toEqual({ from: 55, to: 70 })
    expect(s.subjects.map((x) => [x.name, x.average])).toEqual([['Biology', 45], ['Physics', 80]])
    expect(spanLabel(s.first, s.last)).toBe('8 Sep – 25 Nov 2026')
  })
  it('writes next steps from the weakest subjects and their weakest topic', () => {
    const s = sheetOf(ps, { firstName: 'Kana', gender: 'female', topicsFor: (name) => (name === 'Physics' ? topicsOf(trays, 'Physics') : []) })!
    expect(s.nextSteps.map((x) => x.parts.map((p) => p.text).join(''))).toEqual([
      'Biology is at 45%. Keep taking short quizzes on it.',
      'Physics is the strongest at 80%. Short reviews will keep it there.',
    ])
    expect(s.atHome[0]).toBe('Ask Kana to explain one Biology idea to you in her own words.')
    expect(s.atHome[1]).toBe('Praise the effort: 5 quizzes on this card.')
    const weakPhys = sheetOf([P('2026-11-24', PHYS, 30)], { firstName: 'Sam', topicsFor: () => topicsOf(trays, 'Physics') })!
    expect(weakPhys.nextSteps[0].parts.map((p) => p.text).join('')).toBe('Physics is at 30%. Start with Waves and optics in Gap Maps, then take a new quiz.')
    expect(weakPhys.atHome[0]).toBe('Ask Sam to explain one Physics idea to you in their own words.')
    expect(weakPhys.trend).toBeNull()
  })
  it('says nothing is falling behind when nothing is', () => {
    const s = sheetOf([P('2026-11-24', PHYS, 90)], { firstName: 'Kana' })!
    expect(s.nextSteps.map((x) => x.parts[0].text)).toEqual(['Nothing is falling behind. Keep a quiz or two a week in each subject.'])
    expect(s.atHome[0]).toBe('Ask Kana to teach you one thing they learned this week.')
  })
  it('has nothing to say about an empty card', () => {
    expect(sheetOf([], { firstName: 'Kana' })).toBeNull()
    const none = sheetOf([P('2026-11-24', PHYS, 0, { autoSubmitted: true })], { firstName: 'Kana' })!
    expect(none.average).toBeNull()
    expect(none.grade).toBeNull()
  })
})

describe('the words under the numbers', () => {
  it('reads plainly for each window when the window before is empty', () => {
    const two = [P('2026-11-20', PHYS, 60), P('2026-11-21', PHYS, 70)]
    expect(statsOf(two, 'Physics', [], 'week', TODAY).averageChange).toEqual({ kind: 'note', text: 'No quizzes last week' })
    expect(statsOf(two, 'Physics', [], 'term', TODAY).averageChange).toEqual({ kind: 'note', text: 'None in the 12 weeks before' })
  })
})
