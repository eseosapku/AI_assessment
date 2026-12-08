// The review's states, as a pure reducer (tested in review-machine.test.ts). The screen draws from it; the hop and
// the saving happen around it. question -> answer -> hopping -> the next question, or done.
import { nextQueue } from '@/lib/recall/queue'
import type { RecallRatingValue } from '@/lib/recall/types'

export type ReviewPhase = 'question' | 'answer' | 'hopping' | 'done'

/** One rating: the card, the button, and the pile it went to (a Coming back data-day key: 'today', a date, 'later', 'kept'). */
export type Filed = { id: string; rating: RecallRatingValue; key: string }

export type ReviewState = {
  phase: ReviewPhase
  /** The cards still to review, the one on screen first. While a card hops, the next one is already first. */
  queue: string[]
  /** Ratings given so far, I forgot included. The count's "3" in "3 of 7" is rated + 1. */
  rated: number
  /** The card in the air, while hopping. */
  flying: Filed | null
  /** Every rating, in order. */
  log: Filed[]
  /** Cards forgotten this session (they come round again). */
  again: string[]
  /** Ended with Stop: what was filed stays filed, the queue stays due. */
  stopped: boolean
}

export type ReviewEvent =
  | { type: 'SHOW' }
  | { type: 'RATE'; rating: RecallRatingValue; key: string }
  | { type: 'LANDED' }
  | { type: 'STOP' }

export function startReview(ids: readonly string[]): ReviewState {
  const queue = [...ids]
  return { phase: queue.length ? 'question' : 'done', queue, rated: 0, flying: null, log: [], again: [], stopped: false }
}

/**
 * SHOW only from a question. RATE only from an answer: a second press while the card hops, or a key before the
 * answer shows, changes nothing (one rating per card). LANDED only while hopping. STOP from anywhere but done.
 * Unchanged events return the same object, so React skips the render.
 */
export function reviewMachine(s: ReviewState, e: ReviewEvent): ReviewState {
  switch (e.type) {
    case 'SHOW':
      return s.phase === 'question' ? { ...s, phase: 'answer' } : s
    case 'RATE': {
      if (s.phase !== 'answer' || !s.queue.length) return s
      const id = s.queue[0]
      const filed: Filed = { id, rating: e.rating, key: e.key }
      return {
        ...s,
        phase: 'hopping',
        // I forgot sends it to the back of today's pile; anything else files it.
        queue: nextQueue(s.queue, id, e.rating),
        rated: s.rated + 1,
        flying: filed,
        log: [...s.log, filed],
        again: e.rating === 1 && !s.again.includes(id) ? [...s.again, id] : s.again,
      }
    }
    case 'LANDED':
      if (s.phase !== 'hopping') return s
      return { ...s, phase: s.queue.length ? 'question' : 'done', flying: null }
    case 'STOP':
      return s.phase === 'done' ? s : { ...s, phase: 'done', flying: null, stopped: true }
    default:
      return s
  }
}

/** "3 of 7": the card on screen (or the last one, when done) and how many there are, forgotten ones counted again. */
export function reviewCount(s: ReviewState): { at: number; total: number } {
  const total = s.rated + s.queue.length
  return { at: Math.min(s.rated + 1, total), total }
}

/** Cards that have landed on each pile this session (ComingBack's `added`). I forgot is not filed: it stays in Today. */
export function filedCounts(s: ReviewState): Record<string, number> {
  const out: Record<string, number> = {}
  const inAir = s.phase === 'hopping' ? s.flying : null
  for (const f of s.log) {
    if (f === inAir || f.rating === 1) continue
    out[f.key] = (out[f.key] ?? 0) + 1
  }
  return out
}

const rank = (key: string) => (key === 'today' ? 0 : key === 'later' ? 2 : key === 'kept' ? 3 : 1)

/** Where the cards went, for the done screen: each card once, at its last pile, in the strip's order. */
export function wentSummary(s: ReviewState): { cards: number; again: number; piles: { key: string; count: number }[] } {
  const last = new Map<string, string>()
  for (const f of s.log) if (f.rating !== 1) last.set(f.id, f.key)
  const by = new Map<string, number>()
  for (const key of last.values()) by.set(key, (by.get(key) ?? 0) + 1)
  const piles = [...by.entries()]
    .map(([key, count]) => ({ key, count }))
    .sort((a, b) => rank(a.key) - rank(b.key) || a.key.localeCompare(b.key))
  return { cards: last.size, again: s.again.filter((id) => last.has(id)).length, piles }
}
