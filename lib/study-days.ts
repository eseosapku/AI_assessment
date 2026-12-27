/**
 * Days as 'YYYY-MM-DD' in the student's own time zone, and the streak built on
 * them. Pure: the study plan, Home and the notifications all count days here.
 */

const DAY_MS = 864e5
export const DAY_RE = /^\d{4}-\d{2}-\d{2}$/

/** The day it is in the student's time zone (the browser's). */
export function dayKey(d: Date = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

const ms = (day: string) => Date.parse(`${day}T00:00:00Z`)
export const isDay = (v: unknown): v is string => typeof v === 'string' && DAY_RE.test(v) && Number.isFinite(ms(v)) && new Date(ms(v)).toISOString().slice(0, 10) === v
export const addDays = (day: string, n: number) => new Date(ms(day) + n * DAY_MS).toISOString().slice(0, 10)
/** Whole days from a to b; negative when b is earlier. */
export const daysBetween = (a: string, b: string) => Math.round((ms(b) - ms(a)) / DAY_MS)
/** 0 Sunday to 6 Saturday. */
export const weekdayOf = (day: string) => new Date(ms(day)).getUTCDay()
/** The Monday of that day's week. */
export const mondayOf = (day: string) => addDays(day, -((weekdayOf(day) + 6) % 7))

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
export const weekdayName = (day: string) => DAYS[weekdayOf(day)]
/** "12 March", with the year when it isn't `from`'s. */
export function longDay(day: string, from?: string): string {
  const [y, m, d] = day.split('-').map(Number)
  return `${d} ${MONTHS[m - 1]}${from && from.slice(0, 4) !== day.slice(0, 4) ? ` ${y}` : ''}`
}
/** "today", "tomorrow", "Thursday" within the week, else "12 March". */
export function whenWord(day: string, today: string): string {
  const n = daysBetween(today, day)
  if (n === 0) return 'today'
  if (n === 1) return 'tomorrow'
  if (n === -1) return 'yesterday'
  return n > 1 && n < 7 ? weekdayName(day) : longDay(day, today)
}

/** What a student did on one day. */
export interface StudyDay {
  day: string
  quizzes: { topicId: number | null; subject: string; pct: number }[]
  /** Lessons worked in. */
  lessons: number
  cards: number
}
export const didStudy = (d: StudyDay | undefined) => !!d && (d.quizzes.length > 0 || d.lessons > 0 || d.cards > 0)

export interface Streak {
  /** Days studied in the current run. */
  days: number
  /** Today is already counted. */
  today: boolean
  /** A missed day in this run was forgiven. */
  saved: boolean
}

/**
 * Days studied without letting it lapse, ending today or, until today is done,
 * at the last one. Days the student's plan leaves free never break it, and one
 * missed study day in every seven is let off.
 */
export function streakOf(days: Iterable<string>, today: string, studyWeekdays: readonly number[] = [0, 1, 2, 3, 4, 5, 6]): Streak {
  const done = new Set(days)
  const planned = new Set(studyWeekdays.length ? studyWeekdays : [0, 1, 2, 3, 4, 5, 6])
  let count = 0
  let saved = false
  // Days studied since the last one let off; the first miss of a run is let off too.
  let sinceMiss = 7
  let pendingMiss = false
  const start = done.has(today) ? today : addDays(today, -1)
  for (let d = start, i = 0; i < 2000; d = addDays(d, -1), i++) {
    if (done.has(d)) {
      if (pendingMiss) {
        pendingMiss = false
        saved = true
        sinceMiss = 0
      }
      count++
      sinceMiss++
      continue
    }
    if (!planned.has(weekdayOf(d))) {
      // Free days are skipped, but a run needs something in the last fortnight to be one.
      if (count === 0 && i > 13) break
      continue
    }
    if (pendingMiss || sinceMiss < 7) break
    pendingMiss = true
  }
  return { days: count, today: done.has(today), saved }
}
