/**
 * The study plan: which chapter on which day until the exams. Pure.
 *
 * Only the student's settings are stored. The days themselves are worked out
 * each time from what the Gap Map knows, so a quiz that finds a gap moves it to
 * the front, a chapter that turns out solid drops out, and a missed day simply
 * moves on to the next one instead of piling up.
 */
import { practiceChapterHref } from '@/lib/home/next-up'
import { addDays, daysBetween, didStudy, isDay, weekdayOf, type StudyDay } from '@/lib/study-days'

export interface PlanSettings {
  v: 1
  /** The first exam day, or null when the student has no date. */
  examDate: string | null
  /** Study days: 0 Sunday to 6 Saturday. */
  days: number[]
  /** Subjects by their catalogue key (lower case), in the student's order. */
  subjects: string[]
  /** The day the plan was made. */
  startedOn: string
}

/** A chapter's own page on Gap Maps, where Kana can teach it or quiz it. */
const gapsHref = (topicId: number) => `/studylab/gap-map?chapter=${topicId}`

export type ChapterStanding = 'gap' | 'shaky' | 'solid' | 'none'

/** A chapter of one of the plan's books. Chapters arrive in book order. */
export interface PlanChapter {
  topicId: number
  textbookId: number
  name: string
  subject: string
  art: string | null
  standing: ChapterStanding
  /** Its lowest gap score, when it is a gap. */
  score: number | null
}

export type SessionKind = 'check' | 'fix' | 'firm' | 'new' | 'mix'

export interface PlanSession {
  key: string
  day: string
  kind: SessionKind
  /** The chapter, or the subject's name for a check or a mix. */
  title: string
  subject: string
  art: string | null
  topicId: number | null
  textbookId: number
  /** What it is and about how long: "Quiz, about 15 minutes". */
  what: string
  why: string
  href: string
}

export interface StudyPlan {
  sessions: PlanSession[]
  /** Chapters a day in the main stretch. */
  perDay: number
  /** Chapters still to get through. */
  toDo: number
  /** Chapters that don't fit before the exams, at three a day. */
  leftOver: number
  /** Study days left before the exams, today included if it is one and not done. */
  studyDays: number
  daysToExam: number | null
  /** The student has done today's part. */
  doneToday: boolean
  /** The next session: today's, or the next study day's. */
  next: PlanSession | null
}

export const MAX_PER_DAY = 3
export const MAX_SUBJECTS = 6
/** Without an exam date the plan runs one chapter a day; this is as far as it is worked out. */
const HORIZON_DAYS = 400

export function readPlan(raw: unknown): PlanSettings | null {
  if (!raw || typeof raw !== 'object') return null
  const p = raw as Partial<PlanSettings>
  const days = [...new Set((Array.isArray(p.days) ? p.days : []).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))].sort((a, b) => a - b)
  const subjects = [...new Set((Array.isArray(p.subjects) ? p.subjects : []).filter((s): s is string => typeof s === 'string').map((s) => s.trim().toLowerCase().slice(0, 120)).filter(Boolean))].slice(0, MAX_SUBJECTS)
  if (!days.length || !subjects.length || !isDay(p.startedOn)) return null
  return { v: 1, examDate: isDay(p.examDate) ? p.examDate : null, days, subjects, startedOn: p.startedOn }
}

/** The fullest book for each of the plan's subjects: a class can list a coursebook and its workbook. */
export function planBooks<B extends { subject: string; chapters: readonly unknown[] }>(books: readonly B[], subjects: readonly string[]): B[] {
  return subjects.flatMap((key) => {
    const mine = books.filter((b) => b.subject.trim().toLowerCase() === key && b.chapters.length > 0)
    if (!mine.length) return []
    return [mine.reduce((best, b) => (b.chapters.length > best.chapters.length ? b : best))]
  })
}

/** One from each list in turn, so no subject waits for another to finish. */
function inTurn<T>(lists: T[][]): T[] {
  const out: T[] = []
  for (let i = 0; lists.some((l) => l.length > i); i++) for (const l of lists) if (l[i] !== undefined) out.push(l[i])
  return out
}

type Draft = Omit<PlanSession, 'day' | 'key'>

const chapterDraft = (c: PlanChapter): Draft => {
  const base = { title: c.name, subject: c.subject, art: c.art, topicId: c.topicId, textbookId: c.textbookId }
  if (c.standing === 'gap')
    return { ...base, kind: 'fix', what: 'Lesson, then a quiz', why: c.score === null ? 'This one is a gap' : `${Math.round(c.score)}% last time`, href: gapsHref(c.topicId) }
  if (c.standing === 'shaky')
    return { ...base, kind: 'firm', what: 'Quiz, about 15 minutes', why: 'Nearly there', href: practiceChapterHref(c.topicId, c.textbookId) }
  return { ...base, kind: 'new', what: 'Quiz, about 15 minutes', why: 'Not tried yet', href: practiceChapterHref(c.topicId, c.textbookId) }
}

export function buildPlan(input: {
  settings: PlanSettings
  chapters: readonly PlanChapter[]
  today: string
  /** What was done today, if anything. */
  done?: StudyDay
}): StudyPlan {
  const { settings, today } = input
  const bySubject = settings.subjects
    .map((key) => input.chapters.filter((c) => c.subject.trim().toLowerCase() === key))
    .filter((list) => list.length > 0)

  // A subject nobody has tested opens with one check across its book: it is
  // worth more than a guess at where to start.
  const checks: Draft[] = bySubject
    .filter((list) => list.every((c) => c.standing === 'none'))
    .map((list) => ({
      kind: 'check',
      title: `Check your ${list[0].subject}`,
      subject: list[0].subject,
      art: list[0].art,
      topicId: null,
      textbookId: list[0].textbookId,
      what: 'Quiz, about 15 minutes',
      why: 'Finds your gaps across the book',
      href: `/practice?spread=${list[0].textbookId}`,
    }))
  const gaps = bySubject.flat().filter((c) => c.standing === 'gap').sort((a, b) => (a.score ?? 0) - (b.score ?? 0))
  const rest = inTurn(bySubject.map((list) => [...list.filter((c) => c.standing === 'shaky'), ...list.filter((c) => c.standing === 'none')]))
  const queue: Draft[] = [...gaps.map(chapterDraft), ...checks, ...rest.map(chapterDraft)]
  const toDo = gaps.length + rest.length

  const doneCount = input.done ? input.done.quizzes.length + input.done.lessons : 0
  const exam = settings.examDate
  const daysToExam = exam ? daysBetween(today, exam) : null
  const studies = (day: string) => settings.days.includes(weekdayOf(day))

  const days: string[] = []
  const last = exam ? addDays(exam, -1) : addDays(today, HORIZON_DAYS)
  for (let d = today; daysBetween(d, last) >= 0; d = addDays(d, 1)) {
    if (d === today && (doneCount > 0 || !studies(d))) continue
    if (studies(d)) days.push(d)
  }
  const doneToday = doneCount > 0

  const base = { toDo, studyDays: days.length, daysToExam, doneToday }
  if (!bySubject.length || !days.length) return { ...base, sessions: [], perDay: 1, leftOver: exam && !days.length ? toDo : 0, next: null }

  // The last stretch before the exams is mixed papers, across each book.
  const mixDays = exam && days.length >= 5 ? Math.min(6, Math.max(1, Math.round(days.length * 0.15))) : 0
  const main = days.slice(0, days.length - mixDays)
  const perDay = exam ? Math.min(MAX_PER_DAY, Math.max(1, Math.ceil(queue.length / main.length))) : 1
  const room = main.length * perDay
  const placed = queue.slice(0, room)

  const sessions: PlanSession[] = []
  const put = (day: string, s: Draft) => sessions.push({ ...s, day, key: `${day}-${s.kind}-${s.topicId ?? s.textbookId}-${sessions.length}` })
  let mixes = 0
  const mix = (day: string) => {
    const list = bySubject[mixes++ % bySubject.length]
    put(day, {
      kind: 'mix',
      title: `Mixed ${list[0].subject}`,
      subject: list[0].subject,
      art: list[(mixes * 3) % list.length].art,
      topicId: null,
      textbookId: list[0].textbookId,
      what: 'Quiz across the book',
      why: 'Like the exam: you don’t know what’s coming',
      href: `/practice?spread=${list[0].textbookId}`,
    })
  }

  if (perDay === 1) {
    main.forEach((day, i) => {
      if (placed[i]) put(day, placed[i])
      else if (exam) mix(day)
    })
  } else {
    // Spread evenly, so the load is the same in the first week and the last.
    main.forEach((day, i) => {
      const from = Math.floor((i * placed.length) / main.length)
      const to = Math.floor(((i + 1) * placed.length) / main.length)
      for (const s of placed.slice(from, to)) put(day, s)
    })
  }
  for (const day of days.slice(main.length)) mix(day)

  const leftOver = placed.length < queue.length ? queue.slice(room).filter((s) => s.kind !== 'check').length : 0
  return { ...base, sessions, perDay, leftOver, next: sessions[0] ?? null }
}

/** Days with something done, for the streak. */
export const studiedDays = (activity: readonly StudyDay[]) => activity.filter(didStudy).map((d) => d.day)

/** What Kana says about the plan, in numbers. `b` is drawn bold. */
export function planLineParts(plan: StudyPlan, o: { chapterWord?: string } = {}): (string | { b: string })[] {
  const word = o.chapterWord ?? 'chapter'
  const n = (k: number, w: string) => `${k} ${w}${k === 1 ? '' : 's'}`
  if (plan.daysToExam !== null && plan.daysToExam <= 0) return ['Your exam date has passed. Set the next one and I’ll plan again.']
  if (plan.toDo === 0) return [plan.sessions.length ? 'Every chapter is solid. Mixed papers until the exam.' : 'Every chapter is solid. Nothing left to plan.']
  if (plan.daysToExam === null) return [{ b: n(plan.toDo, word) }, ', one each study day. Give me your exam date and I’ll fit them before it.']
  if (plan.studyDays === 0) return ['No study days left before the exam. Add a day and I’ll fit something in.']
  const pace = plan.perDay === 1 ? 'one a day' : plan.perDay === 2 ? 'up to two a day' : 'up to three a day'
  if (plan.leftOver > 0)
    return [{ b: n(plan.studyDays, 'study day') }, ` for ${n(plan.toDo, word)}. At three a day, `, { b: `${plan.leftOver} won’t fit` }, '. Add a study day, or drop a subject.']
  const mixed = plan.sessions.some((s) => s.kind === 'mix')
  return [{ b: n(plan.studyDays, 'study day') }, ` for ${n(plan.toDo, word)}: ${pace}${mixed ? ', with mixed papers at the end' : ''}.`]
}
