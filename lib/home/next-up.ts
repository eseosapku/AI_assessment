/**
 * Home's model: what to pick up, what to suggest, and what is waiting. Pure, so
 * every rule is tested here and the components only draw.
 *
 * Every suggestion opens Practice with something already on the paper
 * (`/practice?chapter=…&textbook=…` or `/practice?mix=…`, read by
 * PracticeBuilder). Gaps are the Gap Map's chapters (lib/studylab/rack.ts), so
 * Home, Practice and Gap Maps never disagree about a gap.
 */
import type { PausedAssessmentState } from '@/lib/hooks/useStudentDashboard'
import { cleanChapterName } from '@/lib/studylab/rack'
import { paperTitle, subjectName } from '@/components/progress/model'
import { dueWords, plural } from '@/components/practice/model'
import { reviewMinutes } from '@/lib/recall/hub-view'
import { whenWord } from '@/lib/study-days'
import type { PlanSession } from '@/lib/study-plan'

// ── Inputs ──────────────────────────────────────────────────────────────────

/**
 * A chapter that is a gap on the Gap Map, in the student's class. `score` is its lowest gap score;
 * `gapCount` is how many gaps Gap Maps counts in it (its gap sections, or 1 for a chapter judged whole).
 */
export interface HomeGap { topicId: number; textbookId: number; name: string; subject: string; art: string | null; score: number; gapCount: number }

/** Class work that can be started. */
export interface HomeWork {
  id: string
  title: string
  dueAt: string | null
  subject?: string
  classroom?: string | null
  count?: number
  started?: boolean
  topics?: string[]
}

/** A chapter of the class's books, for finding a picture by name. */
export interface HomeChapter { topicId: number; textbookId: number; name: string; subject: string; art: string | null }

/** A finished quiz, newest first. */
export interface RecentQuiz {
  id: string
  title: string
  subject: string
  /** 0–100 */
  pct: number
  /** ms since the epoch */
  at: number
  /** The first chapter it was set on; null for a typed topic. */
  topicId: number | null
  textbookId: number | null
  chapter: string | null
  art: string | null
  /** It has a stored paper to sit again (/assessment?retake=). */
  canRetake: boolean
  isClass: boolean
}

/** A paused quiz as the quiz page stores it, with whatever answers it had. */
export type PausedQuiz = PausedAssessmentState & {
  selectedAnswers?: Record<string, unknown> | null
  longFormAnswers?: Record<string, unknown> | null
  interactiveAnswers?: Record<string, unknown> | null
}

// ── Outputs ─────────────────────────────────────────────────────────────────

export type ResumeKind = 'paused' | 'homework' | 'recall' | 'gap' | 'plan'

/** What the big card shows: everything it draws, and where its button goes. */
export interface CardFields {
  kicker: string
  title: string
  meta: string
  /** One segment per question, true where answered; null when there is nothing to count or too much to draw. */
  segs: boolean[] | null
  /** The bold half of the line under the bar, then the rest. */
  lead: string
  rest: string
  cta: string
  href: string
  art: string | null
  subject: string
  /** A deadline: the kicker is drawn as a warning. */
  due: boolean
  /** The chapter shown, so the suggestions leave it out. */
  topicId: number | null
}

export interface ResumeItem extends CardFields { kind: ResumeKind }

/** The card when nothing is waiting: a first quiz, the next chapter to try, or (with no books to pick from) Practice itself. */
export interface StartItem extends CardFields { kind: 'first' | 'next' | 'open' }

export type LeadItem = ResumeItem | StartItem

export interface Suggestion {
  /** 'again': a fresh quiz on a chapter that went badly. Never called "Retake": on Home that word means sitting the same paper again. */
  kind: 'again' | 'gap' | 'mix' | 'start'
  title: string
  sub: string
  href: string
  /** One picture, or up to three for a mix. */
  arts: (string | null)[]
  subject: string
  /** The tiles are drawn chipped. */
  gap: boolean
}

export interface Starter { topicId: number; textbookId: number; name: string; subject: string; art: string | null }

// ── Words ───────────────────────────────────────────────────────────────────

const DAY_MS = 864e5
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const dayStart = (t: number) => {
  const d = new Date(t)
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
}

/** "today", "yesterday", "5 days ago", "1 week ago", "3 weeks ago", else "on 24 Nov". */
export function agoWords(at: number, now: Date): string {
  const days = Math.round((dayStart(now.getTime()) - dayStart(at)) / DAY_MS)
  if (days <= 0) return 'today'
  if (days === 1) return 'yesterday'
  if (days < 7) return `${days} days ago`
  if (days < 35) return `${plural(Math.floor(days / 7), 'week')} ago`
  const d = new Date(at)
  return `on ${d.getDate()} ${MON[d.getMonth()]}`
}

/** "Yesterday", "5 days ago", "24 Nov": for a row's subtitle. */
export function agoLabel(at: number, now: Date): string {
  const w = agoWords(at, now).replace(/^on /, '')
  return w.charAt(0).toUpperCase() + w.slice(1)
}

export const practiceChapterHref = (topicId: number, textbookId: number) => `/practice?chapter=${topicId}&textbook=${textbookId}`
export const practiceMixHref = (subject: string) => `/practice?mix=${encodeURIComponent(subject)}`

const norm = (s: string) => cleanChapterName(s).toLowerCase().replace(/\s+/g, ' ').trim()
const byScore = (gaps: readonly HomeGap[]) => [...gaps].sort((a, b) => a.score - b.score)
const time = (s: string | null | undefined) => (s ? Date.parse(s) : NaN)

// ── 1. Pick up where you left off ───────────────────────────────────────────

const SEGS_MAX = 20

function answeredOf(p: PausedQuiz, n: number): boolean[] {
  const maps = [p.selectedAnswers, p.longFormAnswers, p.interactiveAnswers].filter((m): m is Record<string, unknown> => !!m && typeof m === 'object')
  if (maps.length === 0) {
    const at = Math.max(0, Math.min(n, Number(p.currentQuestion) || 0))
    return Array.from({ length: n }, (_, i) => i < at)
  }
  const filled = (v: unknown) => v !== undefined && v !== null && !(typeof v === 'string' && !v.trim())
  return Array.from({ length: n }, (_, i) => maps.some((m) => filled(m[String(i)])))
}

function pausedItem(p: PausedQuiz, now: Date, chapters: readonly HomeChapter[]): ResumeItem | null {
  const a = p.assessment
  const n = Array.isArray(a?.questions) ? a.questions.length : 0
  if (!a?.subject || n === 0) return null
  const topics = Array.isArray(a.topics) ? a.topics.map((t) => String(t ?? '')).filter((t) => t.trim()) : []
  const subject = subjectName(a.subject)
  const cur = Math.max(0, Math.min(n - 1, Number(p.currentQuestion) || 0))
  const answered = answeredOf(p, n)
  const left = answered.filter((x) => !x).length
  const pausedAt = time(p.pausedAt)
  const match = topics.length ? chapters.find((c) => norm(c.name) === norm(topics[0])) : undefined
  return {
    kind: 'paused',
    kicker: 'Pick up where you left off',
    title: paperTitle({ assignmentTitle: null, topics, subject: a.subject }),
    meta: [subject, 'practice quiz', Number.isFinite(pausedAt) ? `paused ${agoWords(pausedAt, now)}` : ''].filter(Boolean).join(' · '),
    segs: n <= SEGS_MAX ? answered : null,
    lead: `Question ${cur + 1} of ${n}`,
    rest: left ? `${plural(left, 'question')} to go` : 'all answered, ready to hand in',
    cta: 'Continue',
    href: '/assessment',
    art: match?.art ?? null,
    subject: match?.subject ?? subject,
    due: false,
    topicId: match?.topicId ?? null,
  }
}

/** Due after now and no more than two days away. Overdue work can't be started, so it is never "due soon". */
export function dueSoon(w: HomeWork, now: Date): boolean {
  const t = time(w.dueAt)
  return Number.isFinite(t) && t > now.getTime() && t - now.getTime() <= 2 * DAY_MS
}

function homeworkItem(w: HomeWork, now: Date, chapters: readonly HomeChapter[]): ResumeItem {
  const names = new Set((w.topics ?? []).map(norm))
  const match = chapters.find((c) => names.has(norm(c.name)))
  const subject = (w.subject ?? '').trim()
  return {
    kind: 'homework',
    kicker: w.dueAt ? `Due ${dueWords(w.dueAt, now.getTime()) ?? 'soon'}` : 'Homework',
    title: w.title,
    meta: [w.classroom || subject, 'set by your teacher'].filter(Boolean).join(' · '),
    segs: null,
    lead: w.count ? plural(w.count, 'question') : 'Class work',
    rest: w.started ? 'you have started it' : 'not started yet',
    cta: w.started ? 'Continue' : 'Start',
    href: `/assessment?assignment=${encodeURIComponent(w.id)}`,
    art: match?.art ?? null,
    subject: match?.subject ?? subject,
    due: true,
    topicId: match?.topicId ?? null,
  }
}

function recallItem(n: number): ResumeItem {
  const m = reviewMinutes(n)
  return {
    kind: 'recall',
    kicker: 'Before they slip',
    title: `Review ${plural(n, 'card')}`,
    meta: 'From your quizzes · due today',
    segs: null,
    lead: `About ${plural(m, 'minute')}`,
    rest: 'Recall',
    cta: 'Start review',
    href: '/recall/review',
    art: null,
    subject: '',
    due: false,
    topicId: null,
  }
}

function gapItem(g: HomeGap): ResumeItem {
  return {
    kind: 'gap',
    kicker: 'Your weakest chapter',
    title: g.name,
    meta: `${g.subject} · 10 questions · about 15 minutes`,
    segs: null,
    lead: `${Math.round(g.score)}% last time`,
    rest: 'a short quiz on just this chapter',
    cta: 'Fix it',
    href: practiceChapterHref(g.topicId, g.textbookId),
    art: g.art,
    subject: g.subject,
    due: false,
    topicId: g.topicId,
  }
}

/**
 * The one thing to pick up, in this order: a paused quiz, then homework due
 * within 48 hours or laid on today by the study plan (soonest first), then Recall cards due, then the lowest gap.
 * Null when none of them applies.
 */
export function pickResume(input: {
  paused: PausedQuiz | null
  homework: readonly HomeWork[]
  /** Homework the study plan has for today (lib/plan-work.ts). */
  onToday?: readonly string[]
  recallDue: number
  gaps: readonly HomeGap[]
  now: Date
  /** The class's chapters, to find a paused quiz's or homework's picture by name. */
  chapters?: readonly HomeChapter[]
}): ResumeItem | null {
  const { now } = input
  const chapters = input.chapters ?? []
  const p = input.paused ? pausedItem(input.paused, now, chapters) : null
  if (p) return p
  const planned = new Set(input.onToday ?? [])
  const soon = input.homework.filter((w) => dueSoon(w, now) || planned.has(w.id)).sort((a, b) => (time(a.dueAt) || Infinity) - (time(b.dueAt) || Infinity) || 0)
  if (soon[0]) return homeworkItem(soon[0], now, chapters)
  if (input.recallDue > 0) return recallItem(input.recallDue)
  const g = byScore(input.gaps)[0]
  return g ? gapItem(g) : null
}

/** The study plan's next session, once there is a plan: it takes the place of the weakest gap and of a chapter to try. */
export function planItem(s: PlanSession, today: string): ResumeItem {
  const when = whenWord(s.day, today)
  return {
    kind: 'plan',
    kicker: when === 'today' ? 'Today on your plan' : `${when.charAt(0).toUpperCase()}${when.slice(1)} on your plan`,
    title: s.title,
    meta: s.kind === 'check' || s.kind === 'mix' ? s.what : `${s.subject} · ${s.what}`,
    segs: null,
    lead: s.why,
    rest: '',
    cta: when === 'today' ? 'Start' : 'Do it now',
    href: s.href,
    art: s.art,
    subject: s.subject,
    due: false,
    topicId: s.topicId,
  }
}

/** The card when nothing is waiting: the student's first quiz, or the next chapter to try. */
export function startItem(s: Starter, first: boolean): StartItem {
  return {
    kind: first ? 'first' : 'next',
    kicker: first ? 'Your first quiz' : 'Next up',
    title: s.name,
    meta: `${s.subject} · 10 questions · about 15 minutes`,
    segs: null,
    lead: first ? 'One short quiz shows where your gaps are.' : 'You haven’t tried this chapter yet.',
    rest: '',
    cta: 'Start',
    href: practiceChapterHref(s.topicId, s.textbookId),
    art: s.art,
    subject: s.subject,
    due: false,
    topicId: s.topicId,
  }
}

/** With no chapter to offer (no books for the class yet): open Practice, where any topic or notes will do. */
export function openPracticeItem(first: boolean): StartItem {
  return {
    kind: 'open',
    kicker: first ? 'Your first quiz' : 'Keep going',
    title: 'Make a quiz on anything',
    meta: 'Your books, any topic, your notes or past papers',
    segs: null,
    lead: 'Type a topic or use your notes, and a quiz is written for you.',
    rest: '',
    cta: 'Create',
    href: '/practice',
    art: null,
    subject: '',
    due: false,
    topicId: null,
  }
}

// ── 2. Suggestions ──────────────────────────────────────────────────────────

/** Below this, a chapter's latest score is worth sitting again. */
const RETAKE_BELOW = 70
const MIX_MAX = 5

/**
 * At most three, each opening Practice with something on the paper: practise
 * again the chapter with the lowest recent score (each chapter judged by its
 * latest quiz), quiz the weakest gap, mix the subject with the most gaps. No chapter twice, and none
 * the pick-up card already shows. Starters fill what is left.
 */
export function pickSuggestions(
  recent: readonly RecentQuiz[],
  gaps: readonly HomeGap[],
  opts: { skip?: readonly (number | null)[]; starters?: readonly Starter[]; first?: boolean } = {},
): Suggestion[] {
  const used = new Set<number>((opts.skip ?? []).filter((n): n is number => typeof n === 'number'))
  const out: Suggestion[] = []
  const gapIds = new Set(gaps.map((g) => g.topicId))

  // Practise again: each chapter's latest quiz only.
  const latest = new Map<number, RecentQuiz>()
  for (const q of [...recent].sort((a, b) => b.at - a.at)) {
    if (q.isClass || q.topicId === null || q.textbookId === null) continue
    if (!latest.has(q.topicId)) latest.set(q.topicId, q)
  }
  const low = [...latest.values()]
    .filter((q) => q.pct < RETAKE_BELOW && !used.has(q.topicId as number))
    .sort((a, b) => a.pct - b.pct || b.at - a.at)[0]
  if (low) {
    used.add(low.topicId as number)
    const name = low.chapter || low.title
    out.push({
      kind: 'again',
      title: `Practise ${name} again`,
      sub: `${low.subject} · ${Math.round(low.pct)}% last time`,
      href: practiceChapterHref(low.topicId as number, low.textbookId as number),
      arts: [low.art],
      subject: low.subject,
      gap: gapIds.has(low.topicId as number),
    })
  }

  // The weakest gap not already shown.
  const g = byScore(gaps).find((x) => !used.has(x.topicId))
  if (g) {
    used.add(g.topicId)
    out.push({
      kind: 'gap',
      title: `Quiz your gap: ${g.name}`,
      sub: `${g.subject} · one chapter, 10 questions`,
      href: practiceChapterHref(g.topicId, g.textbookId),
      arts: [g.art],
      subject: g.subject,
      gap: true,
    })
  }

  // Mix: Practice puts up to five gaps of the subject's book with the most gaps on one paper.
  const books = new Map<number, HomeGap[]>()
  for (const x of byScore(gaps)) books.set(x.textbookId, [...(books.get(x.textbookId) ?? []), x])
  const best = new Map<string, HomeGap[]>()
  for (const list of books.values()) {
    const s = list[0].subject
    const cur = best.get(s)
    if (!cur || list.length > cur.length) best.set(s, list)
  }
  const mix = [...best.values()]
    .filter((list) => list.length >= 2)
    .sort((a, b) => b.length - a.length || a[0].score - b[0].score)[0]
  if (mix) {
    const n = Math.min(MIX_MAX, mix.length)
    out.push({
      kind: 'mix',
      title: `Mix your ${mix[0].subject} gaps`,
      sub: `${plural(n, 'chapter')} on one paper`,
      href: practiceMixHref(mix[0].subject),
      arts: mix.slice(0, 3).map((x) => x.art),
      subject: mix[0].subject,
      gap: true,
    })
  }

  for (const s of opts.starters ?? []) {
    if (out.length >= 3) break
    if (used.has(s.topicId)) continue
    used.add(s.topicId)
    const lead = opts.first && out.length === 0
    out.push({
      kind: 'start',
      title: `${lead ? 'Start with' : 'Try'} ${s.name}`,
      sub: `${s.subject} · ${lead ? 'a short first quiz' : '10 questions'}`,
      href: practiceChapterHref(s.topicId, s.textbookId),
      arts: [s.art],
      subject: s.subject,
      gap: false,
    })
  }
  return out.slice(0, 3)
}

/**
 * Chapters to start on: the first untried chapter of each subject in `order`
 * (subject keys, lower case), then the next ones of the first subjects, until
 * `max`. Book order is the catalog's.
 */
export function pickStarters(
  books: readonly { id: number; subject: string; chapters: readonly { id: number; name: string; art: string | null }[] }[],
  opts: { order: readonly string[]; tried: ReadonlySet<number>; skip?: ReadonlySet<number>; max?: number },
): Starter[] {
  const max = opts.max ?? 3
  const key = (s: string) => s.trim().toLowerCase()
  const queues = opts.order
    .map((k) => books.filter((b) => key(b.subject) === k))
    .filter((bs) => bs.length > 0)
    .map((bs) => bs.flatMap((b) => b.chapters.filter((c) => !opts.tried.has(c.id) && !opts.skip?.has(c.id)).map((c) => ({ topicId: c.id, textbookId: b.id, name: c.name, subject: b.subject, art: c.art }))))
  const out: Starter[] = []
  for (let round = 0; out.length < max && queues.some((q) => q.length > round); round++) {
    for (const q of queues) {
      if (out.length >= max) break
      if (q[round] && !out.some((s) => s.name.toLowerCase() === q[round].name.toLowerCase() && s.subject === q[round].subject)) out.push(q[round])
    }
  }
  return out
}

// ── 3. Waiting for you ──────────────────────────────────────────────────────

export interface WaitCard {
  key: 'homework' | 'cards' | 'gaps'
  title: string
  n: number
  sub: string
  /** Wants the student soon: the count is drawn as a warning. */
  need: boolean
  details: string[]
  href: string
}

/**
 * The three counts. Gaps are counted as Gap Maps counts them (each chapter's gaps, added up), so the
 * number matches the page the card opens; the words say how many chapters they are in. Cards name the
 * latest quizzes they come from (`cardSources`, newest first), as the Recall card's fan does.
 */
export function waitingFor(input: { homework: readonly HomeWork[]; recallDue: number; gaps: readonly HomeGap[]; now: Date; anyWork?: boolean; cardSources?: readonly string[] }): WaitCard[] {
  const { now } = input
  const hw = [...input.homework].sort((a, b) => (Number.isFinite(time(a.dueAt)) ? time(a.dueAt) : Infinity) - (Number.isFinite(time(b.dueAt)) ? time(b.dueAt) : Infinity))
  const soon = hw.filter((w) => dueSoon(w, now)).length
  const next = hw.find((w) => Number.isFinite(time(w.dueAt)))
  const due = (w: HomeWork) => dueWords(w.dueAt, now.getTime())
  const gaps = byScore(input.gaps)
  const gapTotal = gaps.reduce((n, g) => n + Math.max(1, g.gapCount || 0), 0)
  const sources = [...new Set((input.cardSources ?? []).map((t) => t.trim()).filter(Boolean))]
  const cards = Math.max(0, input.recallDue)
  return [
    {
      key: 'homework',
      title: 'Homework',
      n: hw.length,
      sub: hw.length
        ? soon ? `${soon} due in the next 2 days` : next ? `Next due ${due(next)}` : `${plural(hw.length, 'piece')} to do`
        : input.anyWork ? 'Nothing to start right now' : 'Nothing set right now',
      need: soon > 0,
      details: hw.slice(0, 2).map((w) => `${w.title} · ${due(w) ?? 'no due date'}`),
      href: '/practice?way=class',
    },
    {
      key: 'cards',
      title: 'Cards to review',
      n: cards,
      sub: cards ? `About ${reviewMinutes(cards)} min` : 'All caught up',
      need: cards > 0,
      details: cards ? sources.slice(0, 2).map((t) => `From ${t}`) : [],
      href: '/recall',
    },
    {
      key: 'gaps',
      title: 'Gaps to fix',
      n: gapTotal,
      sub: gaps.length ? `In ${plural(gaps.length, 'chapter')}` : 'None found yet',
      need: false,
      details: gaps.slice(0, 2).map((g) => g.name),
      href: '/studylab/gap-map',
    },
  ]
}

// ── Kana's one line ─────────────────────────────────────────────────────────

export type SayPart = string | { b: string }
export type HomePose = 'wave' | 'point' | 'happy' | 'think' | 'celebrate'

/** One short line that matches the big card. */
export function kanaHomeLine(lead: LeadItem | null, o: { firstName: string; first?: boolean; soonCount?: number; cards?: number; doneToday?: boolean; daysToExam?: number | null }): { pose: HomePose; line: SayPart[] } {
  if (!lead || lead.kind === 'first' || (lead.kind === 'open' && o.first)) {
    return { pose: 'wave', line: [`Hi ${o.firstName}, I’m Kana! `, { b: 'One short quiz' }, ' and I’ll find your gaps.'] }
  }
  switch (lead.kind) {
    case 'open':
      return { pose: 'happy', line: ['Welcome back! ', { b: 'Make a quiz' }, ' on anything you like.'] }
    case 'paused':
      return { pose: 'point', line: ['You’re partway through ', { b: lead.title }, `. ${lead.rest.charAt(0).toUpperCase()}${lead.rest.slice(1)}.`] }
    case 'homework':
      return { pose: 'point', line: [(o.soonCount ?? 0) > 1 ? 'Busy week! ' : '', { b: lead.title }, ` is ${lead.kicker.charAt(0).toLowerCase()}${lead.kicker.slice(1)}.`] }
    case 'recall': {
      const n = o.cards ?? 0
      return { pose: 'happy', line: [{ b: plural(n, 'card') }, ` ${n === 1 ? 'is' : 'are'} ready. About ${plural(reviewMinutes(n), 'minute')}.`] }
    }
    case 'plan': {
      const d = o.daysToExam ?? null
      const left = d !== null && d > 0 ? ` ${plural(d, 'day')} to your exams.` : ''
      if (o.doneToday) return { pose: 'celebrate', line: [{ b: 'Done for today.' }, left || ' See you next time.'] }
      return { pose: 'happy', line: [o.first ? `Hi ${o.firstName}. ` : '', { b: lead.title }, ` is next.${left}`] }
    }
    case 'gap':
      return { pose: 'think', line: ['Welcome back. ', { b: lead.title }, ' is the one to fix next.'] }
    case 'next':
      return { pose: 'celebrate', line: ['No gaps right now. Next up: ', { b: lead.title }, '.'] }
  }
}
