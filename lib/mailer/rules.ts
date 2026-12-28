/**
 * Who gets which email, and when. Pure: every rule is tested here, and the
 * runner only loads the facts and sends what this says.
 *
 * One email a day at most for each person. The list is in order of what matters
 * most, so on a day with several reasons only the first is sent.
 */
import { readPlan } from '@/lib/study-plan'
import { daysBetween, mondayOf, streakOf, weekdayOf } from '@/lib/study-days'
import type { Email } from './templates'

export type EmailKind = Email['kind']
/** What a person can turn off. `account` cannot be: it is about money they paid. */
export type EmailGroup = 'reminders' | 'weekly' | 'news' | 'account'

export const GROUP: Record<EmailKind, EmailGroup> = {
  ending: 'account', ended: 'account',
  welcome: 'reminders', homework: 'reminders', session: 'reminders', first: 'reminders',
  weekly: 'weekly', news: 'news',
}

export interface EmailPrefs { reminders: boolean; weekly: boolean; news: boolean }
export const ALL_ON: EmailPrefs = { reminders: true, weekly: true, news: true }

export interface Person {
  id: string
  name: string
  email: string
  country: string | null
  createdAt: Date
  subscription: { status: string; expiresAt: Date | null }
  plan: unknown
  prefs: EmailPrefs
  /** Every quiz ever finished. */
  quizzes: number
  /** When they did something in the last five weeks. */
  did: { at: Date; pct?: number; subject?: string }[]
  cardsDue: number
  homework: { id: string; title: string; dueAt: Date }[]
  /** Emails already sent to them. */
  sent: { kind: string; about: string; at: Date }[]
}

/** Reminders arrive as school is out, by the clock where they are. */
export const FROM_HOUR = 16
const LAST_HOUR = 20
/** After this long away, daily reminders are noise. The Sunday email goes on a little longer. */
const QUIET_AFTER_DAYS = 14
const WEEKLY_FOR_DAYS = 28

const ZONES: Record<string, string> = {
  RW: 'Africa/Kigali', NG: 'Africa/Lagos', KE: 'Africa/Nairobi', UG: 'Africa/Kampala', TZ: 'Africa/Dar_es_Salaam', GH: 'Africa/Accra',
  ZA: 'Africa/Johannesburg', ZW: 'Africa/Harare', ZM: 'Africa/Lusaka', BW: 'Africa/Gaborone', MW: 'Africa/Blantyre', CM: 'Africa/Douala',
  ET: 'Africa/Addis_Ababa', EG: 'Africa/Cairo', SN: 'Africa/Dakar', BI: 'Africa/Bujumbura', GB: 'Europe/London', IN: 'Asia/Kolkata', AE: 'Asia/Dubai',
}
export const zoneOf = (country: string | null) => ZONES[String(country ?? '').toUpperCase()] ?? 'Africa/Kigali'

/** The day and hour where they are. */
export function localTime(at: Date, zone: string): { day: string; hour: number } {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' }).formatToParts(at)
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? ''
  return { day: `${get('year')}-${get('month')}-${get('day')}`, hour: Number(get('hour')) }
}

const HOUR = 36e5
const ADDRESS = /^[^\s@<>"]+@[^\s@<>"]+\.[a-z]{2,}$/i
const NOT_REAL = /@(example|test|localhost|invalid)\b|\.(test|example|invalid|local)$/i
/** Mail to made-up addresses bounces, and bounces get an account blocked. */
export const canEmail = (address: string | null | undefined): address is string => !!address && ADDRESS.test(address) && !NOT_REAL.test(address)

export interface Decision { email: Email; about: string }

export function emailFor(p: Person, now: Date): Decision | null {
  if (!canEmail(p.email)) return null
  const zone = zoneOf(p.country)
  const { day: today, hour } = localTime(now, zone)
  const dayOf = (d: Date) => localTime(d, zone).day
  if (hour < 8 || hour > LAST_HOUR) return null
  // News is sent by hand and does not use up the day.
  if (p.sent.some((s) => s.kind !== 'news' && dayOf(s.at) === today)) return null
  const had = (kind: EmailKind, about?: string) => p.sent.some((s) => s.kind === kind && (about === undefined || s.about === about))
  const name = p.name.trim().split(/\s+/)[0] || 'there'

  const { status, expiresAt } = p.subscription
  if (expiresAt && status === 'active') {
    const until = dayOf(expiresAt)
    const left = daysBetween(today, until)
    if (expiresAt > now && left <= 3 && !had('ending', until)) return { email: { kind: 'ending', name, until, today }, about: until }
    if (expiresAt <= now && left >= -3 && !had('ended', until)) return { email: { kind: 'ended', name, until, today }, about: until }
  }

  const plan = readPlan(p.plan)
  const paid = status === 'active' && !!expiresAt && expiresAt > now
  const age = now.getTime() - p.createdAt.getTime()
  const days = [...new Set(p.did.map((d) => dayOf(d.at)))].sort()
  const last = days[days.length - 1] ?? null
  const away = last ? daysBetween(last, today) : Infinity

  if (p.prefs.reminders) {
    if (age > HOUR / 2 && age < 48 * HOUR && !had('welcome')) return { email: { kind: 'welcome', name, hasPlan: !!plan, tried: p.quizzes > 0 }, about: 'once' }
    if (hour >= FROM_HOUR) {
      const due = p.homework
        .filter((h) => h.dueAt > now && daysBetween(today, dayOf(h.dueAt)) <= 1 && !had('homework', h.id))
        .sort((a, b) => a.dueAt.getTime() - b.dueAt.getTime())[0]
      if (due) return { email: { kind: 'homework', name, id: due.id, title: due.title, today: dayOf(due.dueAt) === today }, about: due.id }
    }
  }

  if (hour < FROM_HOUR) return null

  if (p.prefs.weekly && weekdayOf(today) === 0 && away <= WEEKLY_FOR_DAYS && !had('weekly', today)) {
    const monday = mondayOf(today)
    const week = p.did.filter((d) => dayOf(d.at) >= monday)
    const marks = week.filter((d) => typeof d.pct === 'number')
    const best = [...marks].sort((a, b) => (b.pct ?? 0) - (a.pct ?? 0))[0]
    return {
      email: {
        kind: 'weekly', name,
        days: new Set(week.map((d) => dayOf(d.at))).size,
        quizzes: marks.length,
        average: marks.length ? Math.round(marks.reduce((n, d) => n + (d.pct ?? 0), 0) / marks.length) : null,
        best: best?.subject ? { subject: best.subject, pct: Math.round(best.pct ?? 0) } : null,
        cardsDue: p.cardsDue,
        // A different one each week, the same for everybody.
        tip: Math.floor(Date.parse(`${today}T00:00:00Z`) / (7 * 24 * HOUR)),
      },
      about: today,
    }
  }

  if (!p.prefs.reminders) return null

  if (plan && !days.includes(today) && plan.days.includes(weekdayOf(today)) && away <= QUIET_AFTER_DAYS && (!plan.examDate || plan.examDate > today)) {
    const streak = streakOf(days, today, plan.days)
    return {
      email: { kind: 'session', name, streak: streak.days, daysToExam: plan.examDate ? daysBetween(today, plan.examDate) : null, cardsDue: p.cardsDue, paid },
      about: today,
    }
  }

  // Signed up, had a look, never took a quiz: asked once, two days on.
  if (p.quizzes === 0 && age >= 48 * HOUR && age < 6 * 24 * HOUR && !had('first')) return { email: { kind: 'first', name }, about: 'once' }
  return null
}

