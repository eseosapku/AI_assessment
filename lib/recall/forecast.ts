import type { RecallForecast } from './types'

type ForecastCard = { due_at: string | Date; interval_days: number | string }

const DAY = 86_400_000

function utcDay(ms: number): number {
  return Math.floor(ms / DAY)
}

function isoDate(day: number): string {
  return new Date(day * DAY).toISOString().slice(0, 10)
}

/**
 * How many cards come back when. Pure, so the route and local mode share it.
 * Dates are UTC calendar days.
 * - today: due now or earlier, plus anything due later today.
 * - days: the next 6 calendar days, one entry each (zero days included).
 * - kept: interval of 21 days or more (not already due).
 * - later: everything else that is more than 6 days out (in practice 7 to 20 days).
 */
export function bucketForecast(cards: readonly ForecastCard[], now: Date = new Date()): RecallForecast {
  const today = utcDay(now.getTime())
  const days = Array.from({ length: 6 }, (_, i) => ({ date: isoDate(today + i + 1), count: 0 }))
  let todayCount = 0
  let later = 0
  let kept = 0

  for (const c of cards) {
    const due = new Date(c.due_at).getTime()
    if (!Number.isFinite(due)) continue
    const offset = utcDay(due) - today
    if (offset <= 0) {
      todayCount += 1
    } else if (Number(c.interval_days) >= 21) {
      kept += 1
    } else if (offset <= 6) {
      days[offset - 1].count += 1
    } else {
      later += 1
    }
  }
  return { today: todayCount, days, later, kept }
}
