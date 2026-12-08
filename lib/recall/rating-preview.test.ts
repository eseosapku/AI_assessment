import { describe, it, expect } from 'vitest'
import { ratingPreview } from './rating-preview'
import { initialCardState, scheduleReview } from './sm2'

// Tue 8 Dec 2026, local noon, so the test does not depend on the machine's timezone.
const now = new Date(2026, 11, 8, 12, 0, 0)

describe('ratingPreview', () => {
  it('shows the real return times for a new card', () => {
    const p = ratingPreview(initialCardState(now), now)
    expect(p.map(x => x.label)).toEqual(['I forgot', 'Almost', 'Got it', 'Too easy'])
    expect(p.map(x => x.when)).toEqual(['Later today', 'Tomorrow', 'In 3 days \u00b7 Fri', 'In 6 days \u00b7 Mon'])
    expect(p.map(x => x.rating)).toEqual([1, 2, 3, 4])
  })

  it('takes the day from scheduleReview', () => {
    const s = initialCardState(now)
    const p = ratingPreview(s, now)
    p.forEach(x => {
      expect(x.day.toISOString()).toBe(scheduleReview(s, x.rating as 1 | 2 | 3 | 4, now).due_at)
    })
  })

  it('uses weeks and months for long gaps', () => {
    const s = { ease_factor: 2.5, interval_days: 20, repetitions: 3, due_at: now.toISOString() }
    const p = ratingPreview(s, now)
    expect(p[1].when).toBe('In ~4 weeks')
    expect(p[2].when).toBe('In ~2 months')
    const t = { ease_factor: 2.5, interval_days: 6, repetitions: 2, due_at: now.toISOString() }
    expect(ratingPreview(t, now)[2].when).toBe('In ~2 weeks')
  })
})
