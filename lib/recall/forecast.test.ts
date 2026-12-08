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
  it('buckets cards due now, +1, +6, +10 and interval 30', () => {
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
    expect(out.days).toHaveLength(7)
    expect(out.days[0]).toEqual({ date: '2026-12-08', count: 0 })
    expect(out.days[1]).toEqual({ date: '2026-12-09', count: 1 })
    expect(out.days[6]).toEqual({ date: '2026-12-14', count: 1 })
    expect(out.later).toBe(1)
    expect(out.kept).toBe(1)
  })

  it('today means due now or earlier; a card due later today sits in the date for today', () => {
    const out = bucketForecast([{ due_at: at(0, 23), interval_days: 1 }, { due_at: at(0, 10), interval_days: 0 }, { due_at: at(7), interval_days: 7 }, { due_at: at(20), interval_days: 20 }], NOW)
    expect(out.today).toBe(1)
    expect(out.days[0].count).toBe(1)
    expect(out.later).toBe(2)
  })

  it('uses the student own calendar day', () => {
    // 22:30 UTC on the 8th is 00:30 on the 9th in Rwanda (+120).
    const card = [{ due_at: '2026-12-08T22:30:00Z', interval_days: 1 }]
    expect(bucketForecast(card, NOW, 0).days[0].count).toBe(1)
    const rw = bucketForecast(card, NOW, 120)
    expect(rw.days[0]).toEqual({ date: '2026-12-08', count: 0 })
    expect(rw.days[1]).toEqual({ date: '2026-12-09', count: 1 })
  })

  it('moves today at local midnight', () => {
    const late = new Date('2026-12-08T22:30:00Z')
    expect(bucketForecast([], late, 0).days[0].date).toBe('2026-12-08')
    expect(bucketForecast([], late, 120).days[0].date).toBe('2026-12-09')
    expect(bucketForecast([], late, -300).days[0].date).toBe('2026-12-08')
    // due just before now is today in every zone
    expect(bucketForecast([{ due_at: '2026-12-08T22:00:00Z', interval_days: 1 }], late, 120).today).toBe(1)
  })

  it('reads text intervals and dates, and an empty list gives seven zero days', () => {
    const out = bucketForecast([{ due_at: new Date(at(2)) as unknown as string, interval_days: '25' as unknown as number }], NOW)
    expect(out.kept).toBe(1)
    expect(bucketForecast([], NOW)).toEqual({
      today: 0,
      days: ['08', '09', '10', '11', '12', '13', '14'].map((d) => ({ date: `2026-12-${d}`, count: 0 })),
      later: 0,
      kept: 0,
    })
  })
})
