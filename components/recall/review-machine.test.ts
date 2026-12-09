import { describe, expect, it } from 'vitest'
import { filedCounts, reviewCount, reviewMachine, startReview, unsavedOffToday, wentSummary, type ReviewEvent, type ReviewState } from './review-machine'

const run = (s: ReviewState, ...events: ReviewEvent[]) => events.reduce(reviewMachine, s)
const SHOW: ReviewEvent = { type: 'SHOW' }
const LANDED: ReviewEvent = { type: 'LANDED' }
const STOP: ReviewEvent = { type: 'STOP' }
const rate = (rating: 1 | 2 | 3 | 4, key = '2026-12-09'): ReviewEvent => ({ type: 'RATE', rating, key })

describe('reviewMachine', () => {
  it('goes question, answer, hopping, then the next question', () => {
    let s = startReview(['a', 'b'])
    expect(s.phase).toBe('question')
    s = run(s, SHOW)
    expect(s.phase).toBe('answer')
    s = run(s, rate(3))
    expect(s.phase).toBe('hopping')
    expect(s.flying).toEqual({ id: 'a', rating: 3, key: '2026-12-09' })
    expect(s.queue).toEqual(['b'])
    s = run(s, LANDED)
    expect(s.phase).toBe('question')
    expect(s.flying).toBeNull()
  })

  it('ignores a second RATE while the card is still hopping (a fast double press)', () => {
    const hopping = run(startReview(['a', 'b', 'c']), SHOW, rate(3))
    const again = run(hopping, rate(4), rate(1))
    expect(again).toBe(hopping)
    expect(again.log).toHaveLength(1)
    expect(again.queue).toEqual(['b', 'c'])
  })

  it('ignores RATE until the answer is shown, and on the next card until it has landed and been shown', () => {
    const s = startReview(['a', 'b'])
    expect(run(s, rate(3))).toBe(s)
    const landed = run(s, SHOW, rate(3), LANDED)
    expect(run(landed, rate(2))).toBe(landed)
    expect(run(landed, SHOW, rate(2)).log.map((f) => f.id)).toEqual(['a', 'b'])
  })

  it('ignores SHOW and LANDED out of turn', () => {
    const s = startReview(['a'])
    expect(run(s, LANDED)).toBe(s)
    const shown = run(s, SHOW)
    expect(run(shown, SHOW)).toBe(shown)
    const hopping = run(shown, rate(2))
    expect(run(hopping, SHOW)).toBe(hopping)
  })

  it('keeps the session going after I forgot on the last card: the card comes round again', () => {
    let s = run(startReview(['a', 'b']), SHOW, rate(3), LANDED)
    expect(reviewCount(s)).toEqual({ at: 2, total: 2 })
    s = run(s, SHOW, rate(1, 'today'))
    expect(s.phase).toBe('hopping')
    expect(s.queue).toEqual(['b'])
    s = run(s, LANDED)
    expect(s.phase).toBe('question')
    expect(s.queue).toEqual(['b'])
    expect(s.again).toEqual(['b'])
    expect(reviewCount(s)).toEqual({ at: 3, total: 3 })
    s = run(s, SHOW, rate(3), LANDED)
    expect(s.phase).toBe('done')
    expect(reviewCount(s)).toEqual({ at: 3, total: 3 })
  })

  it('counts "3 of 8" style: I forgot adds the card to the end of today', () => {
    let s = startReview(['a', 'b', 'c', 'd', 'e', 'f', 'g'])
    s = run(s, SHOW, rate(3), LANDED)
    expect(reviewCount(s)).toEqual({ at: 2, total: 7 })
    s = run(s, SHOW, rate(1, 'today'))
    expect(reviewCount(s)).toEqual({ at: 3, total: 8 })
    expect(s.queue).toEqual(['c', 'd', 'e', 'f', 'g', 'b'])
  })

  it('"8 of 8" after I forgot on the last of seven', () => {
    let s = startReview(['a', 'b', 'c', 'd', 'e', 'f', 'g'])
    for (let i = 0; i < 6; i++) s = run(s, SHOW, rate(3), LANDED)
    expect(reviewCount(s)).toEqual({ at: 7, total: 7 })
    s = run(s, SHOW, rate(1, 'today'), LANDED)
    expect(reviewCount(s)).toEqual({ at: 8, total: 8 })
    expect(s.phase).toBe('question')
  })

  it('finishes after the last card lands, and shows the last card while it is in the air', () => {
    let s = run(startReview(['a']), SHOW, rate(4, 'kept'))
    expect(s.phase).toBe('hopping')
    expect(s.queue).toEqual([])
    expect(reviewCount(s)).toEqual({ at: 1, total: 1 })
    s = run(s, LANDED)
    expect(s.phase).toBe('done')
    expect(s.stopped).toBe(false)
  })

  it('STOP ends the session from any phase; filed cards stay filed and the rest stay in the queue', () => {
    const mid = run(startReview(['a', 'b', 'c']), SHOW, rate(3), LANDED, SHOW)
    const stopped = run(mid, STOP)
    expect(stopped.phase).toBe('done')
    expect(stopped.stopped).toBe(true)
    expect(stopped.log).toEqual([{ id: 'a', rating: 3, key: '2026-12-09' }])
    expect(stopped.queue).toEqual(['b', 'c'])
    expect(run(stopped, SHOW, rate(2), LANDED)).toBe(stopped)
    const inAir = run(startReview(['a', 'b']), SHOW, rate(2), STOP)
    expect(inAir).toMatchObject({ phase: 'done', stopped: true, flying: null })
    expect(inAir.log).toHaveLength(1)
  })

  it('an empty session is done at once', () => {
    expect(startReview([]).phase).toBe('done')
  })

  it('does not mutate the state it is given', () => {
    const s = startReview(['a', 'b'])
    const frozen = JSON.stringify(s)
    run(s, SHOW, rate(1, 'today'), LANDED, STOP)
    expect(JSON.stringify(s)).toBe(frozen)
  })
})

describe('filedCounts (the "+1"s on the strip)', () => {
  it('counts landed cards by pile, never I forgot, and not the card still in the air', () => {
    let s = run(startReview(['a', 'b', 'c']), SHOW, rate(3, '2026-12-11'), LANDED, SHOW, rate(1, 'today'), LANDED)
    expect(filedCounts(s)).toEqual({ '2026-12-11': 1 })
    s = run(s, SHOW, rate(4, 'kept'))
    expect(filedCounts(s)).toEqual({ '2026-12-11': 1 })
    s = run(s, LANDED)
    expect(filedCounts(s)).toEqual({ '2026-12-11': 1, kept: 1 })
  })
})

describe('wentSummary (the done screen)', () => {
  it('groups each card by where it finally went, in pile order, and counts the forgotten ones that came round', () => {
    let s = startReview(['a', 'b', 'c', 'd', 'e'])
    s = run(s, SHOW, rate(4, 'kept'), LANDED)
    s = run(s, SHOW, rate(3, '2026-12-11'), LANDED)
    s = run(s, SHOW, rate(1, 'today'), LANDED)
    s = run(s, SHOW, rate(2, '2026-12-09'), LANDED)
    s = run(s, SHOW, rate(3, 'later'), LANDED)
    s = run(s, SHOW, rate(2, '2026-12-09'), LANDED)
    expect(s.phase).toBe('done')
    const w = wentSummary(s)
    expect(w.cards).toBe(5)
    expect(w.again).toBe(1)
    expect(w.piles).toEqual([
      { key: '2026-12-09', count: 2 },
      { key: '2026-12-11', count: 1 },
      { key: 'later', count: 1 },
      { key: 'kept', count: 1 },
    ])
  })
})

describe('a rating that did not save (UNSAVED, after the retry failed)', () => {
  const unsaved = (index: number): ReviewEvent => ({ type: 'UNSAVED', index })

  it('is never counted as filed: no "+1", not on the done screen, and it stays on Today', () => {
    let s = run(startReview(['a', 'b', 'c']), SHOW, rate(3, '2026-12-11'), LANDED, SHOW, rate(4, '2026-12-14'), LANDED)
    s = run(s, unsaved(0))
    expect(s.unsaved).toEqual([0])
    expect(filedCounts(s)).toEqual({ '2026-12-14': 1 })
    expect(unsavedOffToday(s)).toBe(1)
    s = run(s, SHOW, rate(2, '2026-12-09'), LANDED)
    expect(s.phase).toBe('done')
    expect(wentSummary(s)).toEqual({ cards: 2, again: 0, unsaved: 1, piles: [{ key: '2026-12-09', count: 1 }, { key: '2026-12-14', count: 1 }] })
  })

  it('works in any phase, while the card is still in the air too, and only once per rating', () => {
    let s = run(startReview(['a', 'b']), SHOW, rate(3, '2026-12-11'))
    s = run(s, unsaved(0), unsaved(0))
    expect(s.unsaved).toEqual([0])
    expect(s.phase).toBe('hopping')
    s = run(s, LANDED)
    expect(filedCounts(s)).toEqual({})
    expect(run(s, unsaved(7))).toBe(s)
  })

  it('an I forgot that did not save stays in the queue and is not taken off Today twice', () => {
    let s = run(startReview(['a']), SHOW, rate(1, 'today'), LANDED, unsaved(0))
    expect(s.queue).toEqual(['a'])
    expect(unsavedOffToday(s)).toBe(0)
    s = run(s, SHOW, rate(3, '2026-12-11'), LANDED)
    expect(wentSummary(s)).toMatchObject({ cards: 1, unsaved: 0 })
  })
})
