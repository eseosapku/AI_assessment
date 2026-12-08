import { describe, expect, it } from 'vitest'
import { comingBackPiles, daysUntil, deckName, dueSource, hubDecks, hubKanaContext, hubState, isoDay, nextBackLine, pileKeyFor, reviewMinutes } from './hub-view'
import { bucketForecast } from './forecast'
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

describe('reviewMinutes', () => {
  it('counts about 15 seconds a card, never under a minute', () => {
    expect(reviewMinutes(7)).toBe(2)
    expect(reviewMinutes(20)).toBe(5)
    expect(reviewMinutes(21)).toBe(5)
    expect(reviewMinutes(60)).toBe(15)
    expect(reviewMinutes(1)).toBe(1)
    expect(reviewMinutes(0)).toBe(1)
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

describe('comingBackPiles (the strip’s contract, which the review relies on)', () => {
  it('puts due-now and later-today cards on one Today pile', () => {
    const p = comingBackPiles({ today: 7, days: days([2, 3, 2, 4, 0, 1, 2]), later: 9, kept: 24 })
    expect(p[0]).toMatchObject({ key: 'today', count: 9, label: 'Today', sub: 'and later today' })
    expect(p[0].spoken).toBe('Today, due now and later today: 9 cards')
    expect(comingBackPiles({ today: 7, days: days([0, 0, 0, 0, 0, 0, 0]), later: 0, kept: 0 })[0]).toMatchObject({ count: 7, sub: 'due now', spoken: 'Today, due now: 7 cards' })
  })

  it('keys each day pile by the forecast’s own date, then later and kept', () => {
    const f = { today: 0, days: days([0, 3, 2, 4, 0, 1, 2]), later: 9, kept: 24 }
    const p = comingBackPiles(f)
    expect(p).toHaveLength(9)
    expect(p.map((x) => x.key)).toEqual(['today', ...f.days.slice(1).map((d) => d.date), 'later', 'kept'])
    expect(p.map((x) => x.count)).toEqual([0, 3, 2, 4, 0, 1, 2, 9, 24])
  })

  it('names tomorrow, then the short day and date', () => {
    const p = comingBackPiles({ today: 0, days: days([0, 3, 2, 4, 0, 1, 2], '2026-12-08'), later: 9, kept: 1 })
    expect(p[1]).toMatchObject({ label: 'Tomorrow', sub: 'Wed 9', short: 'Wed', spoken: 'Tomorrow, Wednesday 9 December: 3 cards' })
    expect(p[2]).toMatchObject({ label: 'Thu 10', sub: '', short: 'Thu', spoken: 'Thursday 10 December: 2 cards' })
    expect(p[7]).toMatchObject({ label: 'Later', short: 'Later', spoken: 'Later, in 1 to 3 weeks: 9 cards' })
    expect(p[8]).toMatchObject({ label: 'Kept for good', short: 'Kept', spoken: 'Kept for good, back in a month or more: 1 card' })
  })

  it('fills the days from today when the forecast has none', () => {
    const now = new Date(2026, 11, 30, 21, 0)
    const p = comingBackPiles({ today: 2, days: [], later: 0, kept: 0 }, now)
    expect(p).toHaveLength(9)
    expect(p[0]).toMatchObject({ key: 'today', count: 2 })
    expect(p.slice(1, 7).map((x) => x.key)).toEqual(['2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03', '2027-01-04', '2027-01-05'])
    expect(p[1]).toMatchObject({ label: 'Tomorrow', sub: 'Thu 31', count: 0 })
    expect(p[2].spoken).toBe('Friday 1 January: 0 cards')
    expect(isoDay(new Date(2027, 0, 5))).toBe('2027-01-05')
  })

  it('adds the cards filed this session to their piles, and says so', () => {
    const f = { today: 4, days: days([0, 3, 2, 4, 0, 1, 2]), later: 9, kept: 24 }
    const p = comingBackPiles(f, new Date(2026, 11, 8, 10), { '2026-12-09': 2, kept: 1, later: 0 })
    expect(p.map((x) => x.count)).toEqual([4, 5, 2, 4, 0, 1, 2, 9, 25])
    expect(p[1].spoken).toBe('Tomorrow, Wednesday 9 December: 5 cards')
    expect(p[8].spoken).toBe('Kept for good, back in a month or more: 25 cards')
    // A key the strip doesn't have changes nothing.
    expect(comingBackPiles(f, new Date(2026, 11, 8, 10), { '2027-03-01': 3 }).map((x) => x.count)).toEqual([4, 3, 2, 4, 0, 1, 2, 9, 24])
  })
})

describe('pileKeyFor (where a rated card lands: the same buckets as the forecast)', () => {
  const now = new Date(2026, 11, 8, 15, 30)
  const at = (dayOffset: number, hour = 9) => new Date(2026, 11, 8 + dayOffset, hour, 0)

  it('due now or earlier is Today; later today is Today too', () => {
    expect(pileKeyFor(now, 0, now)).toBe('today')
    expect(pileKeyFor(at(-2), 1, now)).toBe('today')
    expect(pileKeyFor(at(0, 23), 0, now)).toBe('today')
  })

  it('tomorrow through six days out is that local date', () => {
    expect(pileKeyFor(at(1, 0), 1, now)).toBe('2026-12-09')
    expect(pileKeyFor(at(3), 3, now)).toBe('2026-12-11')
    expect(pileKeyFor(at(6, 23), 6, now)).toBe('2026-12-14')
    expect(pileKeyFor(new Date(2026, 11, 31, 20), 1, new Date(2026, 11, 30, 21))).toBe('2026-12-31')
    expect(pileKeyFor(new Date(2027, 0, 2, 9), 3, new Date(2026, 11, 30, 21))).toBe('2027-01-02')
  })

  it('seven days or more is Later; an interval of 21 days or more is Kept for good, whatever the date', () => {
    expect(pileKeyFor(at(7), 7, now)).toBe('later')
    expect(pileKeyFor(at(20), 20, now)).toBe('later')
    expect(pileKeyFor(at(21), 21, now)).toBe('kept')
    expect(pileKeyFor(at(3), 30, now)).toBe('kept')
    expect(pileKeyFor(at(40).toISOString(), '45', now)).toBe('kept')
  })

  it('never drifts from bucketForecast + comingBackPiles: every card is counted on the pile it would land on', () => {
    const cards = [
      { due_at: at(-3), interval_days: 1 }, { due_at: at(0, 8), interval_days: 0 }, { due_at: at(0, 22), interval_days: 0 },
      { due_at: at(1, 0), interval_days: 1 }, { due_at: at(1, 23), interval_days: 1 }, { due_at: at(2), interval_days: 2 },
      { due_at: at(3), interval_days: 3 }, { due_at: at(3, 18), interval_days: 3 }, { due_at: at(5), interval_days: 5 },
      { due_at: at(6, 23), interval_days: 6 }, { due_at: at(7, 0), interval_days: 7 }, { due_at: at(12), interval_days: 12 },
      { due_at: at(20), interval_days: 20 }, { due_at: at(4), interval_days: 21 }, { due_at: at(30), interval_days: 30 },
      { due_at: at(90), interval_days: 88 },
    ].map((c) => ({ due_at: c.due_at.toISOString(), interval_days: c.interval_days }))
    const piles = comingBackPiles(bucketForecast(cards, now, -now.getTimezoneOffset()), now)
    const tally: Record<string, number> = {}
    for (const c of cards) {
      const key = pileKeyFor(c.due_at, c.interval_days, now)
      tally[key] = (tally[key] ?? 0) + 1
    }
    expect(Object.keys(tally).every((k) => piles.some((p) => p.key === k))).toBe(true)
    for (const p of piles) expect([p.key, tally[p.key] ?? 0]).toEqual([p.key, p.count])
  })
})

describe('daysUntil', () => {
  it('counts local calendar days, not 24-hour blocks', () => {
    const now = new Date(2026, 11, 8, 23, 50)
    expect(daysUntil(new Date(2026, 11, 9, 0, 10), now)).toBe(1)
    expect(daysUntil(new Date(2026, 11, 8, 23, 59), now)).toBe(0)
    expect(daysUntil(new Date(2027, 0, 4, 9), now)).toBe(27)
  })
})
