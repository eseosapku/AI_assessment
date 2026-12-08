import { describe, expect, it } from 'vitest'
import { deckName, dueSource, hubDecks, hubKanaContext, hubMinutes, hubState, nextBackLine } from './hub-view'
import { kanaLine } from './kana-line'
import type { RecallDeck, RecallForecast, RecallSummary } from './types'

const deck = (over: Partial<RecallDeck>): RecallDeck => ({
  id: over.id ?? Math.random().toString(36).slice(2),
  user_id: 'u',
  title: 'NERDC Senior Secondary 1 — Physics — missed items',
  subject: 'NERDC Senior Secondary 1 — Physics',
  created_at: '2026-12-08T10:00:00Z',
  card_count: 0,
  due_count: 0,
  art: null,
  chapter: null,
  sourceQuiz: null,
  sourceDate: null,
  ...over,
})

const days = (counts: number[], from = '2026-12-08'): RecallForecast['days'] => {
  const [y, m, d] = from.split('-').map(Number)
  return counts.map((count, i) => {
    const x = new Date(y, m - 1, d + i)
    return { date: `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`, count }
  })
}

const summary = (over: Partial<RecallSummary>): RecallSummary => ({
  due_today: 0,
  total_cards: 0,
  decks: [],
  forecast: { today: 0, days: days([0, 0, 0, 0, 0, 0, 0]), later: 0, kept: 0 },
  storage: 'database',
  ...over,
})

describe('hubState', () => {
  it('is new with no cards, clear with none due, busy from 40 due', () => {
    expect(hubState({ due_today: 0, total_cards: 0 })).toBe('new')
    expect(hubState({ due_today: 0, total_cards: 12 })).toBe('clear')
    expect(hubState({ due_today: 7, total_cards: 52 })).toBe('due')
    expect(hubState({ due_today: 39, total_cards: 52 })).toBe('due')
    expect(hubState({ due_today: 60, total_cards: 228 })).toBe('busy')
  })
})

describe('hubMinutes', () => {
  it('counts about 15 seconds a card, never under a minute', () => {
    expect(hubMinutes(7)).toBe(2)
    expect(hubMinutes(20)).toBe(5)
    expect(hubMinutes(60)).toBe(15)
    expect(hubMinutes(1)).toBe(1)
  })
})

describe('hubDecks', () => {
  it('puts a chapter quizzed twice in one row, most due first, with the subject plain', () => {
    const rows = hubDecks([
      deck({ id: 'a', chapter: 'Mechanics', card_count: 6, due_count: 1, art: '/gap-art/matter-mechanics.v1.svg', sourceQuiz: 'Mechanics quiz', sourceDate: '2026-11-18T12:37:28Z' }),
      deck({ id: 'b', chapter: 'Waves and optics', card_count: 8, due_count: 8, sourceQuiz: 'Waves and optics quiz', sourceDate: '2026-12-07T06:55:29Z' }),
      deck({ id: 'c', chapter: 'Waves and optics', card_count: 7, due_count: 0, art: '/gap-art/matter-waves-and-optics.v1.svg', sourceQuiz: 'Waves and optics quiz', sourceDate: '2026-12-01T02:44:59Z' }),
    ])
    expect(rows.map((r) => [r.name, r.cards, r.due])).toEqual([['Waves and optics', 15, 8], ['Mechanics', 6, 1]])
    expect(rows[0].subject).toBe('Physics')
    expect(rows[0].family).toBe('matter')
    // The picture comes from whichever deck has one.
    expect(rows[0].art).toBe('/gap-art/matter-waves-and-optics.v1.svg')
    expect(rows[0].fromQuiz).toBe(true)
  })

  it('keeps a mixed quiz (no chapter) as its own row, named after its subject', () => {
    const rows = hubDecks([
      deck({ id: 'x', card_count: 4, due_count: 2, sourceQuiz: 'NERDC Senior Secondary 1 — Physics quiz', sourceDate: '2026-12-02T00:00:00Z' }),
      deck({ id: 'y', card_count: 3, due_count: 1, sourceQuiz: 'NERDC Senior Secondary 1 — Physics quiz', sourceDate: '2026-12-03T00:00:00Z' }),
    ])
    expect(rows.map((r) => r.name)).toEqual(['Physics quiz', 'Physics quiz'])
    expect(rows[0].art).toBeNull()
  })

  it('works for local decks with no source fields', () => {
    const rows = hubDecks([{ id: 'l', user_id: 'u', title: 'Biology — missed items', subject: 'Biology', created_at: '', card_count: 3, due_count: 3 }])
    expect(rows[0]).toMatchObject({ name: 'Biology quiz', subject: 'Biology', family: 'life', art: null, fromQuiz: false, due: 3 })
    expect(dueSource([{ id: 'l', user_id: 'u', title: 'Biology — missed items', subject: 'Biology', created_at: '', card_count: 3, due_count: 3 }])).toBe('from your Biology quiz')
  })
})

describe('deckName', () => {
  it('keeps a title that is not just the subject', () => {
    expect(deckName({ chapter: null, title: 'Cell division lesson', subject: 'Biology' }, 'Biology')).toBe('Cell division lesson')
  })
})

describe('dueSource', () => {
  it('counts quizzes, not duplicate decks of one quiz', () => {
    const twice = { chapter: 'Waves and optics', sourceQuiz: 'Waves and optics quiz', sourceDate: '2026-12-07T06:55:29Z', due_count: 8 }
    expect(dueSource([deck({ id: '1', ...twice }), deck({ id: '2', ...twice })])).toBe('from your Waves and optics quiz')
    expect(dueSource([
      deck({ id: '1', ...twice }),
      deck({ id: '3', chapter: 'Mechanics', sourceDate: '2026-11-18T12:37:28Z', due_count: 1 }),
      deck({ id: '4', chapter: 'Mechanics', sourceDate: '2026-11-19T12:37:28Z', due_count: 0 }),
    ])).toBe('from 2 of your quizzes')
  })
})

describe('nextBackLine', () => {
  it('names the day the next cards come back', () => {
    expect(nextBackLine({ today: 0, days: days([0, 3, 2, 4, 0, 1, 2]), later: 9, kept: 24 })).toBe('Nothing is due. The next 3 cards come back tomorrow, Wednesday 9 Dec.')
    expect(nextBackLine({ today: 0, days: days([0, 0, 0, 1, 0, 0, 0]), later: 0, kept: 0 })).toBe('Nothing is due. The next card comes back on Friday 11 Dec.')
    expect(nextBackLine({ today: 0, days: days([2, 0, 0, 0, 0, 0, 0]), later: 0, kept: 0 })).toBe('Nothing is due yet. The next 2 cards come back later today.')
    expect(nextBackLine({ today: 0, days: days([0, 0, 0, 0, 0, 0, 0]), later: 5, kept: 0 })).toBe('Nothing is due. The next cards come back in 1 to 3 weeks.')
    expect(nextBackLine({ today: 0, days: days([0, 0, 0, 0, 0, 0, 0]), later: 0, kept: 0 })).toBe('Nothing is due.')
  })
})

describe('hubKanaContext', () => {
  const now = new Date(2026, 11, 8, 18, 0)
  it('names the chapter with most cards due', () => {
    const decks = [
      deck({ chapter: 'Plant nutrition', due_count: 2, card_count: 12, subject: 'Biology' }),
      deck({ chapter: 'Stoichiometry', due_count: 1, card_count: 9, subject: 'Chemistry' }),
    ]
    const s = summary({ due_today: 3, total_cards: 21, decks })
    const line = kanaLine(hubKanaContext(s, hubDecks(decks), now))
    expect(line.text).toBe('3 cards are due. 2 are from Plant nutrition.')
  })
  it('says "come back tomorrow" only when cards do', () => {
    const tomorrow = summary({ total_cards: 5, forecast: { today: 0, days: days([0, 3, 0, 0, 0, 0, 0]), later: 2, kept: 0 } })
    expect(kanaLine(hubKanaContext(tomorrow, [], now)).text).toBe('Nothing due today. Come back tomorrow.')
    const friday = summary({ total_cards: 5, forecast: { today: 0, days: days([0, 0, 0, 3, 0, 0, 0]), later: 2, kept: 0 } })
    expect(kanaLine(hubKanaContext(friday, [], now)).text).toBe('Nothing due today.')
  })
  it('uses the busy and new lines', () => {
    expect(kanaLine(hubKanaContext(summary({ due_today: 60, total_cards: 228 }), [], now)).text).toBe('60 is a lot. 20 now is still worth it.')
    expect(kanaLine(hubKanaContext(summary({}), [], now)).kind).toBe('new')
  })
})
