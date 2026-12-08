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
 * Dates are the student's own calendar days: offsetMin is minutes east of UTC
 * (Rwanda +120, Nigeria +60), the same as -new Date().getTimezoneOffset().
 * - today: due now or earlier (the same test as due_today).
 * - days: 7 entries, the student's today through the next 6 dates, zeros
 *   included. Today's entry holds cards due later today, not yet due.
 * - kept: interval of 21 days or more (not already due).
 * - later: everything else that is more than 6 days out (7 to 20 days in practice).
 */
export function bucketForecast(cards: readonly ForecastCard[], now: Date = new Date(), offsetMin = 0): RecallForecast {
  const shift = (Number.isFinite(offsetMin) ? offsetMin : 0) * 60_000
  const today = utcDay(now.getTime() + shift)
  const days = Array.from({ length: 7 }, (_, i) => ({ date: isoDate(today + i), count: 0 }))
  let todayCount = 0
  let later = 0
  let kept = 0

  for (const c of cards) {
    const due = new Date(c.due_at).getTime()
    if (!Number.isFinite(due)) continue
    if (due <= now.getTime()) {
      todayCount += 1
      continue
    }
    const offset = Math.max(0, utcDay(due + shift) - today)
    if (Number(c.interval_days) >= 21) kept += 1
    else if (offset <= 6) days[offset].count += 1
    else later += 1
  }
  return { today: todayCount, days, later, kept }
}
