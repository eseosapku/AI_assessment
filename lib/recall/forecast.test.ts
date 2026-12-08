import { describe, expect, it } from 'vitest'
import { bucketForecast } from './forecast'

const NOW = new Date('2026-12-08T10:00:00Z')
const at = (days: number, hour = 9) => {
  const d = new Date(NOW)
  d.setUTCDate(d.getUTCDate() + days)
  d.setUTCHours(hour, 0, 0, 0)
  return d.toISOString()
}

describe('bucketForecast', () => {
  it('buckets cards due today, +1, +6, +10 and interval 30', () => {
    const out = bucketForecast(
      [
        { due_at: at(0, 8), interval_days: 0 },
        { due_at: at(-3), interval_days: 1 },
        { due_at: at(1), interval_days: 1 },
        { due_at: at(6), interval_days: 6 },
        { due_at: at(10), interval_days: 10 },
        { due_at: at(30), interval_days: 30 },
      ],
      NOW,
    )
    expect(out.today).toBe(2)
    expect(out.days).toHaveLength(6)
    expect(out.days[0]).toEqual({ date: '2026-12-09', count: 1 })
    expect(out.days[5]).toEqual({ date: '2026-12-14', count: 1 })
    expect(out.days.slice(1, 5).every((d) => d.count === 0)).toBe(true)
    expect(out.later).toBe(1)
    expect(out.kept).toBe(1)
  })

  it('counts a card due later today as today, and a +7 card as later', () => {
    const out = bucketForecast([{ due_at: at(0, 23), interval_days: 1 }, { due_at: at(7), interval_days: 7 }, { due_at: at(20), interval_days: 20 }], NOW)
    expect(out.today).toBe(1)
    expect(out.later).toBe(2)
  })

  it('reads text intervals and dates, and an empty list gives six zero days', () => {
    const out = bucketForecast([{ due_at: new Date(at(2)) as unknown as string, interval_days: '25' as unknown as number }], NOW)
    expect(out.kept).toBe(1)
    const empty = bucketForecast([], NOW)
    expect(empty).toEqual({
      today: 0,
      days: ['09', '10', '11', '12', '13', '14'].map((d) => ({ date: `2026-12-${d}`, count: 0 })),
      later: 0,
      kept: 0,
    })
  })
})
