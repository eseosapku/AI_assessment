/**
 * Homework on the study plan. Pure.
 *
 * Chapters are placed by lib/study-plan.ts. Work a teacher has set has its own
 * date, so it is laid beside them: on the last study day before it is due, so
 * there is a night to spare, and never on a day already gone.
 */
import type { HomeWork } from '@/lib/home/next-up'
import type { PlanSettings } from '@/lib/study-plan'
import { addDays, dayKey, daysBetween, weekdayOf, whenWord } from '@/lib/study-days'

export interface PlanWork {
  id: string
  title: string
  subject: string
  classroom: string | null
  day: string
  /** "Due tomorrow", "Due Friday", "It was due on 3 January", or "No due date". */
  due: string
  /** Due today or tomorrow, or late. */
  urgent: boolean
  count: number | null
  started: boolean
  topics: string[]
  href: string
}

const atTime = (iso: string | null) => (iso ? new Date(iso).getTime() : NaN)

export function planWork(work: readonly HomeWork[], settings: Pick<PlanSettings, 'days'> | null, today: string): PlanWork[] {
  const studies = (day: string) => !settings || settings.days.includes(weekdayOf(day))
  return work
    .map((w): PlanWork => {
      const at = atTime(w.dueAt)
      const dueDay = Number.isFinite(at) ? dayKey(new Date(at)) : null
      return {
        id: w.id,
        title: w.title,
        subject: (w.subject ?? '').trim(),
        classroom: w.classroom ?? null,
        day: dueDay ? dayFor(dueDay, today, studies) : nextStudyDay(today, studies),
        due: !dueDay ? 'No due date' : dueDay < today ? `It was due ${whenWord(dueDay, today)}` : `Due ${whenWord(dueDay, today)}`,
        urgent: !!dueDay && daysBetween(today, dueDay) <= 1,
        count: w.count ?? null,
        started: !!w.started,
        topics: w.topics ?? [],
        href: `/assessment?assignment=${encodeURIComponent(w.id)}`,
      }
    })
    .sort((a, b) => a.day.localeCompare(b.day) || Number(b.urgent) - Number(a.urgent))
}

function dayFor(dueDay: string, today: string, studies: (d: string) => boolean): string {
  // From the day before it is due, back to today.
  for (let d = addDays(dueDay, -1); d >= today; d = addDays(d, -1)) if (studies(d)) return d
  // No study day left before then: the day before if that is still to come, else now.
  const before = addDays(dueDay, -1)
  return before > today ? before : today
}

function nextStudyDay(today: string, studies: (d: string) => boolean): string {
  for (let i = 0; i < 7; i++) if (studies(addDays(today, i))) return addDays(today, i)
  return today
}
