import { scheduleReview, type RecallCardState, type RecallRating } from './sm2'

const LABELS: Record<RecallRating, string> = { 1: 'I forgot', 2: 'Almost', 3: 'Got it', 4: 'Too easy' }
const SHORT_DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

export type RatingPreview = { rating: RecallRating; label: string; when: string; day: Date }

/** Whole local calendar days from `now` to `day`. */
function calendarDays(now: Date, day: Date): number {
  const a = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())
  const b = Date.UTC(day.getFullYear(), day.getMonth(), day.getDate())
  return Math.round((b - a) / 86400000)
}

export function whenLabel(days: number, day: Date): string {
  if (days <= 0) return 'Later today'
  if (days === 1) return 'Tomorrow'
  if (days < 7) return `In ${days} days \u00b7 ${SHORT_DAYS[day.getDay()]}`
  if (days < 28) return `In ~${Math.round(days / 7)} ${Math.round(days / 7) === 1 ? 'week' : 'weeks'}`
  const months = Math.max(1, Math.round(days / 30))
  return `In ~${months} ${months === 1 ? 'month' : 'months'}`
}

/** The four buttons, each with the real day scheduleReview would give the card. */
export function ratingPreview(card: RecallCardState, now: Date): RatingPreview[] {
  return ([1, 2, 3, 4] as RecallRating[]).map(rating => {
    const day = new Date(scheduleReview(card, rating, now).due_at)
    return { rating, label: LABELS[rating], when: whenLabel(calendarDays(now, day), day), day }
  })
}
