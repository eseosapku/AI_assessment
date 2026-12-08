import { describe, it, expect } from 'vitest'
import { buildRack, nextFix, type RackChapter } from '@/lib/studylab/rack'
import {
  allLine, chapterHref, chapterStateWord, chapterTileLabel, lastQuizLabel, noteLines, pickQuiz, plateFace, quizFix, quizLine, quizView, quizzesOf,
  sheetWords, splitByClass, trayLocation, stageOf, stateLabel,
} from './model'

// Two books and a typed topic. Scores are the latest attempt; `lowest` the lowest it has been.
const sec = (id: number, name: string, score: number | null, lowest: number | null = score, attempts = 4) => ({ id, name, score, lowest, attempts })
const books = () => [
  {
    id: 1, name: 'Cambridge IGCSE Biology Coursebook',
    topics: [
      { id: 10, name: 'Enzymes', subtopics: [sec(101, 'Enzyme action', 30), sec(102, 'pH and enzymes', 64), sec(103, 'Temperature and enzymes', 88)] },
      { id: 11, name: 'Plant nutrition', subtopics: [sec(111, 'Photosynthesis', 38), sec(112, 'Leaves', 90, 90)] },
      { id: 12, name: 'Cells', subtopics: [sec(121, 'Animal cells', 90, 40), sec(122, 'Plant cells', null)] },
      { id: 13, name: 'Respiration', subtopics: [sec(131, 'Aerobic', null)] },
    ],
    assessments: [
      { id: 'bio-old', created_at: '2026-11-01T09:00:00Z', topic_ids: [12], subtopic_ids: [121] },
      { id: 'mixed', created_at: '2026-11-20T09:00:00Z', topic_ids: [10, 11], subtopic_ids: [101, 102, 111] },
    ],
  },
  {
    id: 2, name: 'Cambridge IGCSE Physics Coursebook',
    topics: [
      { id: 20, name: 'Electrical circuits', subtopics: [sec(201, 'Resistors', 42), sec(202, 'Circuit symbols', 78)] },
      { id: 21, name: 'Forces and motion', score: 35, lowest: 35, subtopics: [sec(211, 'Speed', null, null, 0)] },
      { id: 22, name: 'Light', subtopics: [sec(221, 'Reflection', 85)] },
    ],
    assessments: [
      { id: 'mixed', created_at: '2026-11-20T09:00:00Z', topic_ids: [20, 21, 22], subtopic_ids: [201, 202, 211, 221] },
      { id: 'mixed', created_at: '2026-11-18T09:00:00Z', topic_ids: [20], subtopic_ids: [] },
    ],
  },
  { id: null, name: 'Volcanoes', topics: [], assessments: [{ id: 'own', created_at: '2026-11-10T09:00:00Z', percentage: 40 }] },
]
const trays = buildRack(books())
const chapter = (name: string): RackChapter => trays.flatMap((t) => t.chapters).find((c) => c.name === name)!

describe('tile labels', () => {
  it('counts gaps when the chapter is judged by sections', () => {
    expect(stateLabel('gap', 2, false)).toEqual({ text: '2 gaps', tone: 'gap' })
    expect(stateLabel('gap', 1, false)).toEqual({ text: '1 gap', tone: 'gap' })
  })
  it('says Gap for a chapter judged as a whole', () => expect(stateLabel('gap', 1, true)).toEqual({ text: 'Gap', tone: 'gap' }))
  it('words every other state', () => {
    expect(stateLabel('shaky', 0, false)?.text).toBe('Shaky')
    expect(stateLabel('solid', 0, false)?.text).toBe('Solid')
    expect(stateLabel('gold', 0, false)).toEqual({ text: 'Fixed', tone: 'fixed' })
  })
  it('gives an untried chapter no label', () => expect(stateLabel('none', 0, false)).toBeNull())
  it('labels real chapters', () => {
    expect(chapterTileLabel(chapter('Enzymes'))?.text).toBe('1 gap')
    expect(chapterTileLabel(chapter('Forces and motion'))?.text).toBe('Gap')
    expect(chapterTileLabel(chapter('Cells'))?.text).toBe('Fixed')
    expect(chapterTileLabel(chapter('Light'))?.text).toBe('Solid')
    expect(chapterTileLabel(chapter('Respiration'))).toBeNull()
    expect(chapterTileLabel(chapter('Volcanoes'))?.text).toBe('Gap')
  })
})

describe('the last quiz', () => {
  it('lists each quiz once, newest first, at its newest result', () => {
    const qs = quizzesOf(books())
    expect(qs.map((q) => q.id)).toEqual(['mixed', 'own', 'bio-old'])
    expect(qs[0].at).toBe('2026-11-20T09:00:00Z')
  })
  it('picks the newest, or the one a link asks for', () => {
    expect(pickQuiz(books())?.id).toBe('mixed')
    expect(pickQuiz(books(), 'bio-old')?.id).toBe('bio-old')
    expect(pickQuiz(books(), 'missing')).toBeNull()
    expect(pickQuiz([])).toBeNull()
  })
})

describe("one quiz's gaps, grouped by subject", () => {
  const view = quizView(trays, pickQuiz(books(), 'mixed')!)

  it('groups them by subject, with only gaps and shaky chapters', () => {
    expect(view.placed).toBe(true)
    expect(view.clear).toBe(false)
    expect(view.groups.map((g) => g.subject)).toEqual(['Biology', 'Physics'])
    expect(view.groups[0].tiles.map((t) => t.chapter.name)).toEqual(['Enzymes', 'Plant nutrition'])
    // Light is solid, so it is not one of this quiz's gaps.
    expect(view.groups[1].tiles.map((t) => t.chapter.name)).toEqual(['Forces and motion', 'Electrical circuits'])
  })

  it('counts only the sections the quiz asked about', () => {
    const enzymes = view.groups[0].tiles[0]
    expect(enzymes.sections.map((s) => s.name)).toEqual(['Enzyme action', 'pH and enzymes'])
    expect(enzymes.gapCount).toBe(1)
    expect(enzymes.label?.text).toBe('1 gap')
    expect(view.groups[0].gapCount).toBe(2)
  })

  it('opens each tile on its lowest gap', () => {
    expect(view.groups[0].tiles[0].href).toBe(chapterHref(10, 101))
    expect(view.groups[1].tiles[1].href).toBe(chapterHref(20, 201))
  })

  it('treats a chapter judged as a whole as one gap and opens it whole', () => {
    const forces = view.groups[1].tiles[0]
    expect(forces.whole).toBe(true)
    expect(forces.label?.text).toBe('Gap')
    expect(forces.href).toBe(chapterHref(21))
  })

  it('shows everything a quiz covered when it left no gaps', () => {
    const clear = quizView(trays, pickQuiz(books(), 'bio-old')!)
    expect(clear.clear).toBe(true)
    expect(clear.groups).toHaveLength(1)
    expect(clear.groups[0].tiles.map((t) => [t.chapter.name, t.label?.text])).toEqual([['Cells', 'Fixed']])
  })

  it('finds a typed topic by its name', () => {
    const own = quizView(trays, pickQuiz(books(), 'own')!)
    expect(own.groups.map((g) => g.subject)).toEqual(['Your own topics'])
    expect(own.groups[0].tiles[0].chapter.name).toBe('Volcanoes')
  })

  it('places nothing for a quiz that recorded no chapters', () => {
    const v = quizView(trays, { id: 'x', at: null, bookId: 1, bucket: 'Biology', topicIds: [], subtopicIds: [] })
    expect(v.placed).toBe(false)
    expect(v.groups).toEqual([])
  })

  it("sends Let's fix it to the link's focus, else the lowest gap", () => {
    expect(quizFix(view)).toEqual({ href: chapterHref(10, 101), name: 'Enzyme action' })
    expect(quizFix(view, 'Resistors')).toEqual({ href: chapterHref(20, 201), name: 'Resistors' })
    expect(quizFix(view, 'Plant nutrition')?.href).toBe(chapterHref(11, 111))
    expect(quizFix(view, 'Nothing like it')?.name).toBe('Enzyme action')
    expect(quizFix(quizView(trays, pickQuiz(books(), 'bio-old')!))).toBeNull()
  })
})

describe("Kana's line", () => {
  it('says where the gaps came from, in one short line', () => {
    const v = quizView(trays, pickQuiz(books())!)
    const l = quizLine(v, quizFix(v))
    expect(`${l.before}${l.strong}${l.after}`).toBe('These came from your last quiz. Work on them.')
    expect(l.action).toEqual({ label: "Let's fix it", href: chapterHref(10, 101) })
  })
  it('celebrates a quiz with no gaps', () => {
    const v = quizView(trays, pickQuiz(books(), 'bio-old')!)
    const l = quizLine(v, null)
    expect(`${l.before}${l.strong}${l.after}`).toBe('No gaps from your last quiz.')
    expect(l.pose).toBe('celebrate')
    expect(l.action).toBeNull()
  })
  it('calls an older quiz a link opened "this quiz"', () => {
    const v = quizView(trays, pickQuiz(books(), 'bio-old')!)
    const l = quizLine(v, null, false)
    expect(`${l.before}${l.strong}${l.after}`).toBe('No gaps left from this quiz.')
    const m = quizView(trays, pickQuiz(books())!)
    expect(quizLine(m, quizFix(m), false).before).toBe('These came from this quiz. ')
  })
  it("names the lowest gap over every subject, in the demo's words", () => {
    const l = allLine(trays, nextFix(trays), false)
    expect(`${l.before}${l.strong}${l.after}`).toBe("You have 5 gaps. Let's start with Enzyme action, it's your lowest.")
    expect(l.action?.label).toBe("Let's fix it")
  })
  it('invites a new student to a first quiz', () => {
    expect(allLine([], null, false).action).toEqual({ label: 'Take a quiz', href: '/practice' })
    expect(allLine([], null, true).before).toContain("aren't on chapters")
  })
})

const say = (w: { before: string; strong: string; after: string }) => `${w.before}${w.strong}${w.after}`

describe("Kana's ticket, in the demo's words", () => {
  it('cannot stand on a gap, and fills Teach me this', () => {
    const enzymes = chapter('Enzymes')
    const w = sheetWords(enzymes, enzymes.sections[0])
    expect(say(w)).toBe('Enzyme action is on 30%. Too broken for me to stand on. Want me to teach it, then you retake it?')
    expect(w).toMatchObject({ strong: 'Enzyme action', primary: 'teach', second: 'retake' })
  })
  it('says a smashed plate is in pieces', () => {
    const b = buildRack([{ id: 9, name: 'Maths', topics: [{ id: 90, name: 'Algebra', subtopics: [sec(901, 'Factorising', 12)] }] }])[0].chapters[0]
    expect(say(sheetWords(b, b.sections[0]))).toContain("It's in pieces, and I can't even stand on it.")
  })
  it('fills Retake on a shaky or solid plate', () => {
    const enzymes = chapter('Enzymes')
    expect(say(sheetWords(enzymes, enzymes.sections[1]))).toBe('pH and enzymes is on 64%. It holds me, just. Retake it and close the crack?')
    expect(sheetWords(enzymes, enzymes.sections[2])).toMatchObject({ primary: 'second', second: 'retake' })
    expect(say(sheetWords(enzymes, enzymes.sections[2]))).toBe('Temperature and enzymes is solid, on 88%. Nothing to fix here.')
  })
  it('says a fixed plate went up', () => {
    const c = chapter('Cells')
    expect(say(sheetWords(c, c.sections[0]))).toBe('Animal cells went from 40 to 90%. Fixed, and solid underfoot.')
  })
  it('offers Quiz me on a section nobody has tried', () => {
    const r = chapter('Respiration')
    expect(say(sheetWords(r, r.sections[0]))).toBe("You haven't tried Aerobic yet. A short quiz shows me where you stand.")
    expect(sheetWords(r, r.sections[0]).second).toBe('quiz')
  })
  it('speaks for a chapter judged as a whole by its name', () => {
    const f = chapter('Forces and motion')
    expect(sheetWords(f, null)).toMatchObject({ strong: 'Forces and motion', second: 'retake', primary: 'teach' })
  })
  it('cheers a mended plate and names the next', () => {
    const e = chapter('Enzymes')
    expect(say(sheetWords(e, e.sections[1], { name: 'Enzyme action', next: e.sections[1] }))).toBe('Yes! Enzyme action is whole, and it holds me. Next up, pH and enzymes.')
  })
})

describe('plates', () => {
  it('has five stages from smashed to whole', () => {
    expect([null, 10, 30, 55, 70, 90].map(stageOf)).toEqual(['none', 's0', 's1', 's2', 's3', 's4'])
  })
  it('words a plate as the demo does', () => {
    expect(plateFace(chapter('Cells'), chapter('Cells').sections[0])).toMatchObject({ line: 'Fixed, 40 → 90%', tone: 'fixed', stage: 's4' })
    expect(plateFace(chapter('Cells'), chapter('Cells').sections[1])).toMatchObject({ line: 'Not tried yet', tone: 'none', stage: 'none' })
    expect(plateFace(chapter('Enzymes'), chapter('Enzymes').sections[0])).toMatchObject({ line: '30%, a gap', tone: 'gap', stage: 's1' })
    expect(plateFace(chapter('Enzymes'), chapter('Enzymes').sections[1]).line).toBe('64%, shaky')
  })
  it('shows a chapter judged as a whole on every plate', () => {
    const f = chapter('Forces and motion')
    expect(plateFace(f, f.sections[0])).toMatchObject({ line: 'Chapter quiz 35%, a gap', band: 'gap' })
  })
})

describe('the chapter card and note', () => {
  it("names the selected section, without making up what it teaches", () => {
    const e = chapter('Enzymes')
    expect(noteLines(e, e.sections[0])).toEqual({ heading: 'Enzyme action', lines: ['The key ideas in Enzyme action, one step at a time.', 'Then a few quick questions to check it has stuck.'] })
    const f = chapter('Forces and motion')
    expect(noteLines(f, null)).toEqual({ heading: 'Forces and motion', lines: ['Speed'] })
  })
  it('says when the last quiz was', () => {
    const c = buildRack([{ id: 9, name: 'Maths', topics: [{ id: 90, name: 'Algebra', subtopics: [{ ...sec(901, 'Factorising', 40), last_assessed: '2026-11-16T10:00:00Z' }] }] }])[0].chapters[0]
    expect(lastQuizLabel(c, new Date('2026-12-07T09:00:00Z'))).toBe('Last quiz 16 Nov')
    expect(lastQuizLabel(c, new Date('2026-11-22T09:00:00Z'))).toBe('Last quiz 6 days ago')
    expect(lastQuizLabel(chapter('Respiration'))).toBeNull()
  })
  it('words the chapter state', () => {
    expect(chapterStateWord(chapter('Forces and motion'))).toEqual({ text: 'A gap', tone: 'gap' })
    expect(chapterStateWord(chapter('Cells'))).toEqual({ text: 'Fixed', tone: 'fixed' })
    expect(chapterStateWord(chapter('Respiration'))).toEqual({ text: 'Not tried yet', tone: 'none' })
    expect(chapterStateWord(chapter('Light'))).toBeNull()
  })
})

describe('splitByClass', () => {
  it('keeps the class books and sums up the rest', () => {
    const { mine, other } = splitByClass(trays, new Set([1]))
    expect(mine.map((t) => t.subject)).toContain('Biology')
    expect(mine.some((t) => t.subject === 'Physics')).toBe(false)
    expect(other).toEqual([{ label: 'Physics (Cambridge IGCSE)', count: expect.any(Number) }])
    expect(other[0].count).toBeGreaterThan(0)
  })
  it('always keeps typed topics', () => {
    const { mine } = splitByClass(trays, new Set([99]))
    expect(mine.some((t) => t.chapters.every((c) => c.ownTopic))).toBe(true)
    expect(mine.some((t) => t.subject === 'Biology')).toBe(false)
  })
  it('puts a level in the label', () => {
    const t = [{ ...trays.find((x) => x.subject === 'Physics')!, level: 'AS Level' }]
    expect(splitByClass(t, new Set([1])).other[0].label).toBe('Physics (AS Level)')
  })
  it('has nothing other when every book is in the class', () => {
    expect(splitByClass(trays, new Set([1, 2])).other).toEqual([])
  })
  it('gives an empty mine and every tray as other when no book is in the class', () => {
    const { mine, other } = splitByClass(trays.filter((t) => !t.chapters.every((c) => c.ownTopic)), new Set([99]))
    expect(mine).toEqual([])
    expect(other.length).toBeGreaterThan(0)
  })
})

describe('trayLocation', () => {
  it('finds a tray in mine or other, and null before the map has loaded', () => {
    const phys = trays.find((t) => t.subject === 'Physics')!
    const split = splitByClass(trays, new Set([1]))
    expect(trayLocation(split, phys.key)).toBe('other')
    expect(trayLocation(split, trays.find((t) => t.subject === 'Biology')!.key)).toBe('mine')
    expect(trayLocation(splitByClass([], new Set([1])), phys.key)).toBeNull()
  })
})
