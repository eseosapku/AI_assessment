/**
 * The Progress page's model: papers in, everything the three tabs show out.
 * One subject at a time; a week, four weeks or twelve weeks at a time; topic
 * strength from the Gap Map's chapters (lib/studylab/rack.ts), so Progress and
 * Gap Maps never disagree about a topic. Pure, so every rule is tested here.
 */
import { bookTitle } from '@/lib/studylab/book-title'
import { cleanChapterName, type RackChapter, type RackTray } from '@/lib/studylab/rack'
import { quizDisplayTitle } from '@/lib/quiz-display-title'
import { GRADE_BOUNDARIES, gradeOf } from '@/components/results/model'

export { GRADE_BOUNDARIES, gradeOf }

// ── Days ─────────────────────────────────────────────────────────────────────

export const DAY = 864e5
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const MONTH = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

/** A local calendar day as a whole number, so day arithmetic never trips on time zones or clock changes. */
export function dayOf(d: Date): number {
  return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY
}
const utc = (n: number) => new Date(n * DAY)
/** "24 Nov" */
export const fmtDay = (n: number) => `${utc(n).getUTCDate()} ${MON[utc(n).getUTCMonth()]}`
/** "24 Nov 2026" */
export const fmtDayYear = (n: number) => `${fmtDay(n)} ${utc(n).getUTCFullYear()}`
/** "Tue" */
export const weekdayOf = (n: number) => WD[utc(n).getUTCDay()]
/** The Monday on or before a day. */
export const weekStartOf = (n: number) => n - ((utc(n).getUTCDay() + 6) % 7)

// ── Papers ───────────────────────────────────────────────────────────────────

/** One row of /api/progress. */
export interface PaperRow {
  id: string
  assessmentId?: string | null
  createdAt: string | null
  percentage: number
  totalQuestions?: number | null
  subject: string
  difficulty?: string | null
  textbookId?: number | null
  topicIds?: number[]
  topics?: string[]
  fromAssignment?: boolean
  assignmentTitle?: string | null
  autoSubmitted?: boolean
  unanswered?: boolean
}

export interface Paper {
  id: string
  /** ms since the epoch, for ordering within a day */
  at: number
  day: number
  /** 0–100, unrounded, for averages */
  exact: number
  /** 0–100, rounded, for display */
  pct: number
  grade: string
  /** The subject a student would name: "Physics", not the book's file name. */
  subject: string
  title: string
  isClass: boolean
  /** In averages: not ended by the proctor, and something was answered. */
  counts: boolean
  excludedReason: string | null
  topicIds: number[]
  totalQuestions: number | null
}

/** "Physics" from "NERDC Senior Secondary 1 — Physics"; the same reading Gap Maps gives a book. */
export function subjectName(raw: unknown): string {
  const s = String(raw ?? '').trim()
  return s ? bookTitle(s).subject : 'Other'
}

/** A quiz named by what it was on: its assignment's title, else its chapters, else its subject. */
export function paperTitle(row: Pick<PaperRow, 'assignmentTitle' | 'topics' | 'subject'>): string {
  const set = String(row.assignmentTitle ?? '').trim()
  if (set) return set
  const names = [...new Set((row.topics ?? []).map((t) => cleanChapterName(String(t ?? ''))).filter(Boolean))]
  if (names.length === 1) return names[0]
  if (names.length === 2) return `${names[0]} and ${names[1]}`
  if (names.length > 2) return `${names[0]}, ${names[1]} and ${names.length - 2} more`
  return quizDisplayTitle(row.subject)
}

export function toPaper(row: PaperRow): Paper | null {
  const when = row.createdAt ? new Date(row.createdAt) : null
  if (!when || Number.isNaN(when.getTime())) return null
  const exact = Math.max(0, Math.min(100, Number.isFinite(Number(row.percentage)) ? Number(row.percentage) : 0))
  const pct = Math.round(exact)
  const excludedReason = row.autoSubmitted
    ? 'Ended early, not counted in your average'
    : row.unanswered
      ? 'No answers given, not counted in your average'
      : null
  return {
    id: String(row.id),
    at: when.getTime(),
    day: dayOf(when),
    exact,
    pct,
    grade: gradeOf(pct),
    subject: subjectName(row.subject),
    title: paperTitle(row),
    isClass: !!row.fromAssignment,
    counts: !excludedReason,
    excludedReason,
    topicIds: Array.isArray(row.topicIds) ? row.topicIds.filter((n) => Number.isInteger(n) && n > 0) : [],
    totalQuestions: row.totalQuestions && row.totalQuestions > 0 ? row.totalQuestions : null,
  }
}

/** Newest first; ties by time, then id, so the order never jumps between renders. */
export function toPapers(rows: readonly PaperRow[]): Paper[] {
  return rows.map(toPaper).filter((p): p is Paper => !!p).sort((a, b) => b.at - a.at || b.id.localeCompare(a.id))
}

const mean = (xs: readonly number[]) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : null)
/** The average of the papers that count, or null when none do. */
export function averageOf(papers: readonly Paper[]): number | null {
  return mean(papers.filter((p) => p.counts).map((p) => p.exact))
}

// ── Subjects ─────────────────────────────────────────────────────────────────

const SUBJECT_COLOUR: Record<string, string> = {
  Mathematics: '#1F6FD1',
  'Further Mathematics': '#3B5BDB',
  'Additional Mathematics': '#3B5BDB',
  Biology: '#2E8B45',
  Chemistry: '#D0582B',
  Physics: '#0E8FA6',
  Science: '#0F9D8A',
  Geography: '#8A55D0',
  History: '#B5485D',
  English: '#C2410C',
  'Literature in English': '#BE185D',
  Economics: '#A16207',
  'Computer Science': '#4F46E5',
  ICT: '#4F46E5',
  Agriculture: '#4D7C0F',
}
const PALETTE = ['#1F6FD1', '#2E8B45', '#D0582B', '#0E8FA6', '#8A55D0', '#B5485D', '#A16207', '#4F46E5', '#0F9D8A', '#BE185D']

/** A subject's dot colour: fixed for the common ones, steady for the rest. */
export function subjectColour(name: string): string {
  if (SUBJECT_COLOUR[name]) return SUBJECT_COLOUR[name]
  let h = 0
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0
  return PALETTE[h % PALETTE.length]
}

export interface SubjectChip {
  name: string
  count: number
  latest: number
  colour: string
}

/** Every subject with a paper: most papers first, then the most recent, then by name. */
export function subjectsOf(papers: readonly Paper[]): SubjectChip[] {
  const by = new Map<string, SubjectChip>()
  for (const p of papers) {
    const s = by.get(p.subject) ?? { name: p.subject, count: 0, latest: 0, colour: subjectColour(p.subject) }
    s.count += 1
    s.latest = Math.max(s.latest, p.at)
    by.set(p.subject, s)
  }
  return [...by.values()].sort((a, b) => b.count - a.count || b.latest - a.latest || a.name.localeCompare(b.name))
}

/** The subject the page opens on: the one asked for if it exists, else the one with the latest paper. */
export function pickSubject(papers: readonly Paper[], wanted?: string | null): string | null {
  if (wanted && papers.some((p) => p.subject === wanted)) return wanted
  return papers.length ? [...papers].sort((a, b) => b.at - a.at)[0].subject : null
}

// ── Time windows ─────────────────────────────────────────────────────────────

export type Period = 'week' | 'month' | 'term'
export const PERIOD: Record<Period, { len: number; word: string; none: string; cap: string; label: string }> = {
  week: { len: 7, word: 'last week', none: 'No quizzes last week', cap: 'Last 7 days', label: 'Week' },
  month: { len: 28, word: 'last month', none: 'No quizzes last month', cap: 'Last 4 weeks', label: 'Month' },
  term: { len: 84, word: 'the 12 weeks before', none: 'None in the 12 weeks before', cap: 'Last 12 weeks', label: 'Term' },
}

/** This window [a, b] ends today; the one before it is [pa, pb]. */
export function windowOf(period: Period, today: number) {
  const L = PERIOD[period].len
  return { a: today - L + 1, b: today, pa: today - 2 * L + 1, pb: today - L }
}
const inDays = (p: Paper, a: number, b: number) => p.day >= a && p.day <= b

// ── Topics: the Gap Map's chapters ───────────────────────────────────────────

export type Level = 'weak' | 'mid' | 'strong' | 'none'
export const LEVEL_WORD: Record<Level, string> = { weak: 'Weak', mid: 'Getting there', strong: 'Strong', none: 'Not tried yet' }

export interface Topic {
  id: number
  name: string
  level: Level
  /** The score that decides it, 0–100; null when untried. */
  score: number | null
  /** Where Practise opens: the chapter, on its weakest section when it has one. */
  href: string
}

export function levelOfState(state: RackChapter['state']): Level {
  return state === 'gap' ? 'weak' : state === 'shaky' ? 'mid' : state === 'solid' || state === 'gold' ? 'strong' : 'none'
}

export function gapMapChapterHref(topicId: number, sectionId?: number | null): string {
  return `/studylab/gap-map?chapter=${topicId}${sectionId ? `&section=${sectionId}` : ''}`
}
export function gapMapSubjectHref(subject: string | null): string {
  return subject ? `/studylab/gap-map?subject=${encodeURIComponent(subject)}` : '/studylab/gap-map'
}

function topicOf(c: RackChapter): Topic {
  const level = levelOfState(c.state)
  const tried = c.sections.filter((s) => s.band !== 'none' && s.score !== null)
  const worst = (band: string) =>
    tried.filter((s) => s.band === band).sort((x, y) => (x.score as number) - (y.score as number))[0] ?? null
  // The section Practise opens on: the lowest gap, else the lowest shaky one.
  const open = c.wholeChapter ? null : worst('gap') ?? worst('shaky')
  let score: number | null = null
  if (c.wholeChapter) score = c.wholeChapter.score
  else if (open) score = open.score
  else if (tried.length) score = Math.round(tried.reduce((s, x) => s + (x.score as number), 0) / tried.length)
  return { id: c.topicId, name: c.name, level, score, href: gapMapChapterHref(c.topicId, open?.subtopicId ?? null) }
}

/** A subject's chapters, from every Gap Map tray (book) on that subject, in book order. */
export function topicsOf(trays: readonly RackTray[] | null, subject: string): Topic[] {
  if (!trays) return []
  const out: Topic[] = []
  const seen = new Set<number>()
  for (const t of trays) {
    if (t.key === 'own-topics' || t.subject !== subject) continue
    for (const c of [...t.chapters].sort((x, y) => x.order - y.order)) {
      if (seen.has(c.topicId)) continue
      seen.add(c.topicId)
      out.push(topicOf(c))
    }
  }
  return out
}

/**
 * How many of a subject's chapters were strong at the end of a day, by quiz
 * scores: a chapter is strong when the latest counting quiz on it by then
 * scored 80% or more. Used only for the change, never for the count itself.
 */
export function strongByQuizzesAt(papers: readonly Paper[], topicIds: ReadonlySet<number>, day: number): number {
  const latest = new Map<number, Paper>()
  for (const p of papers) {
    if (!p.counts || p.day > day) continue
    for (const id of p.topicIds) {
      if (!topicIds.has(id)) continue
      const cur = latest.get(id)
      if (!cur || p.at > cur.at) latest.set(id, p)
    }
  }
  let n = 0
  for (const p of latest.values()) if (p.exact >= 80) n++
  return n
}

// ── Overview: the three numbers ──────────────────────────────────────────────

export type Change =
  | { kind: 'delta'; value: number; unit: string; vs: string }
  | { kind: 'note'; text: string }

export interface Stats {
  average: number | null
  averageChange: Change
  strong: number | null
  topicCount: number
  strongChange: Change
  taken: number
  takenChange: Change
}

const delta = (d: number, vs: string, unit = ''): Change => ({ kind: 'delta', value: Math.round(d), unit, vs })
const note = (text: string): Change => ({ kind: 'note', text })

export function statsOf(papers: readonly Paper[], subject: string, topics: readonly Topic[], period: Period, today: number): Stats {
  const mine = papers.filter((p) => p.subject === subject)
  const w = windowOf(period, today)
  const { word, none, cap } = PERIOD[period]
  const cur = mine.filter((p) => inDays(p, w.a, w.b))
  const prev = mine.filter((p) => inDays(p, w.pa, w.pb))
  const avg = averageOf(cur)
  const pAvg = averageOf(prev)
  const before = mine.some((p) => p.day <= w.pb)

  const averageChange: Change =
    avg !== null && pAvg !== null
      ? delta(avg - pAvg, word, '%')
      : note(
          !mine.length
            ? 'No quizzes yet'
            : avg === null
              ? `None in the ${cap.toLowerCase()}`
              : mine.length === 1
                ? 'Your first quiz'
                : none,
        )

  const topicCount = topics.length
  const strong = topicCount ? topics.filter((t) => t.level === 'strong').length : null
  const tried = topics.filter((t) => t.level !== 'none').length
  const ids = new Set(topics.map((t) => t.id))
  const strongChange: Change = !topicCount
    ? note(mine.length ? 'Not linked to topics' : 'None tried yet')
    : before
      ? delta((strong ?? 0) - strongByQuizzesAt(mine, ids, w.pb), word)
      : note(tried ? `${tried} of ${topicCount} tried` : 'None tried yet')

  const takenChange: Change = before
    ? delta(cur.length - prev.length, word)
    : note(!mine.length ? 'Take one to start' : mine.length === 1 ? 'Your first one' : 'All new')

  return {
    average: avg === null ? null : Math.round(avg),
    averageChange,
    strong,
    topicCount,
    strongChange,
    taken: cur.length,
    takenChange,
  }
}

// ── Overview: the chart ──────────────────────────────────────────────────────

export interface Bar {
  a: number
  b: number
  label: string
  tip: string
  /** Quizzes in the bar, counted or not. */
  n: number
  /** Their average, rounded; null for a bar with nothing in it. */
  value: number | null
}

/** Week: one bar a day. Month and Term: one bar a week, ending today. */
export function barsOf(papers: readonly Paper[], subject: string, period: Period, today: number): Bar[] {
  const mine = papers.filter((p) => p.subject === subject)
  const out: Omit<Bar, 'n' | 'value'>[] = []
  if (period === 'week') {
    for (let i = 6; i >= 0; i--) {
      const d = today - i
      out.push({ a: d, b: d, label: i === 0 ? 'Today' : weekdayOf(d), tip: i === 0 ? 'Today' : `${weekdayOf(d)} ${fmtDay(d)}` })
    }
  } else {
    const n = PERIOD[period].len / 7
    for (let i = n - 1; i >= 0; i--) {
      const b = today - 7 * i
      const a = b - 6
      out.push({ a, b, label: i === 0 ? 'This week' : fmtDay(a), tip: `${fmtDay(a)} to ${fmtDay(b)}` })
    }
  }
  return out.map((x) => {
    const inBar = mine.filter((p) => inDays(p, x.a, x.b))
    const v = averageOf(inBar)
    return { ...x, n: inBar.length, value: v === null ? null : Math.round(v) }
  })
}

// ── Overview: needs work, and the one next step ──────────────────────────────

export interface Needs {
  /** At most three: weakest first, or untried ones to start with when nothing is tried. */
  list: Topic[]
  /** Every weak or getting-there topic, weakest first. */
  tried: Topic[]
  startHere: boolean
  /** True when the tried topics not listed are all strong. */
  restStrong: boolean
}

export function needsOf(topics: readonly Topic[]): Needs {
  const rank = (t: Topic) => (t.level === 'weak' ? 0 : 1)
  const tried = topics
    .filter((t) => t.level === 'weak' || t.level === 'mid')
    .sort((a, b) => rank(a) - rank(b) || (a.score ?? 0) - (b.score ?? 0))
  const anyTried = topics.some((t) => t.level !== 'none')
  const startHere = !anyTried && topics.length > 0
  const list = startHere ? topics.slice(0, 3) : tried.slice(0, 3)
  const restStrong = anyTried && tried.length < 3 && topics.some((t) => t.level === 'strong')
  return { list, tried, startHere, restStrong }
}

export interface NextStep {
  /** The line, in parts, so the topic's name can be bold without any HTML. */
  parts: { text: string; bold?: boolean }[]
  button: 'Fix my gaps' | 'Take a quiz'
  href: string
  firstQuiz: boolean
}

/** Short names for the line: "Maths", not "Mathematics". */
const SHORT: Record<string, string> = { Mathematics: 'Maths', 'Further Mathematics': 'Further Maths', 'Additional Mathematics': 'Additional Maths' }
export const shortSubject = (s: string) => SHORT[s] ?? s

export function nextStepOf(papers: readonly Paper[], subject: string | null, topics: readonly Topic[]): NextStep {
  const quiz = (text: string, firstQuiz = false): NextStep => ({ parts: [{ text }], button: 'Take a quiz', href: '/practice', firstQuiz })
  if (!subject) return quiz('Take a short quiz and your scores, topics and gaps show here.')
  const mine = papers.filter((p) => p.subject === subject)
  const S = shortSubject(subject)
  if (!mine.length) return quiz(`No ${subject} yet. Take a short quiz to see where you stand.`)
  if (!topics.length) return quiz(`Your ${S} quizzes aren’t linked to topics yet. Take one from Practice to see your gaps.`, mine.length === 1)
  const { tried } = needsOf(topics)
  const w = tried[0]
  if (!w) {
    return topics.some((t) => t.level === 'strong')
      ? quiz(`Every ${S} topic you’ve tried is strong. Try a new topic next.`, mine.length === 1)
      : quiz(`Take a ${S} quiz to see where you stand.`, mine.length === 1)
  }
  const fix = (parts: NextStep['parts']): NextStep => ({ parts, button: 'Fix my gaps', href: w.href, firstQuiz: mine.length === 1 })
  if (mine.length === 1) return fix([{ text: 'Good start. Fix the gaps in ' }, { text: w.name, bold: true }, { text: ', then try another topic.' }])
  return w.level === 'weak'
    ? fix([{ text: w.name, bold: true }, { text: ` is your weakest ${S} topic. Fix its gaps first.` }])
    : fix([{ text: w.name, bold: true }, { text: ` is the ${S} topic to push next. Fix its gaps first.` }])
}

/** Strength in five steps, for the little bar beside a topic. */
export const segmentsOf = (score: number | null) => (score === null ? 0 : Math.max(1, Math.min(5, Math.round(score / 20))))

// ── Your papers ──────────────────────────────────────────────────────────────

export type Order = 'new' | 'old'

export function sortPapers(papers: readonly Paper[], order: Order): Paper[] {
  const s = [...papers].sort((a, b) => b.at - a.at || b.id.localeCompare(a.id))
  return order === 'old' ? s.reverse() : s
}

/** Search by topic, subject, type ("class", "quiz") or date ("24 Nov", "November"). */
export function searchPapers(papers: readonly Paper[], query: string): Paper[] {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
  if (!words.length) return [...papers]
  return papers.filter((p) => {
    const hay = [p.title, p.subject, p.isClass ? 'class assignment work' : 'quiz', fmtDay(p.day), MONTH[utc(p.day).getUTCMonth()], `${p.pct}%`, p.grade]
      .join(' ')
      .toLowerCase()
    return words.every((w) => hay.includes(w))
  })
}

export interface MonthGroup {
  key: string
  name: string
  papers: Paper[]
}

/** Papers in month groups, in the order given. A month outside this year carries its year. */
export function groupByMonth(papers: readonly Paper[], today: number): MonthGroup[] {
  const thisYear = utc(today).getUTCFullYear()
  const out: MonthGroup[] = []
  for (const p of papers) {
    const d = utc(p.day)
    const key = `${d.getUTCFullYear()}-${d.getUTCMonth()}`
    let g = out[out.length - 1]
    if (!g || g.key !== key) {
      g = { key, name: MONTH[d.getUTCMonth()] + (d.getUTCFullYear() === thisYear ? '' : ` ${d.getUTCFullYear()}`), papers: [] }
      out.push(g)
    }
    g.papers.push(p)
  }
  return out
}

// ── Report card ──────────────────────────────────────────────────────────────

export type PaperType = 'all' | 'quiz' | 'class'

export function ofType(papers: readonly Paper[], type: PaperType): Paper[] {
  return papers.filter((p) => (type === 'quiz' ? !p.isClass : type === 'class' ? p.isClass : true))
}

export interface WeekGroup {
  key: string
  start: number
  label: string
  papers: Paper[]
}

/** "23 – 29 Nov", or "30 Nov – 6 Dec" across a month. */
export function weekLabel(start: number): string {
  const end = start + 6
  const s = utc(start)
  const e = utc(end)
  return s.getUTCMonth() === e.getUTCMonth() ? `${s.getUTCDate()} – ${e.getUTCDate()} ${MON[e.getUTCMonth()]}` : `${fmtDay(start)} – ${fmtDay(end)}`
}

/** Monday-to-Sunday weeks, newest first (and newest first inside), or oldest first throughout. */
export function weeksOf(papers: readonly Paper[], order: Order = 'new'): WeekGroup[] {
  const by = new Map<number, WeekGroup>()
  for (const p of sortPapers(papers, order)) {
    const start = weekStartOf(p.day)
    let g = by.get(start)
    if (!g) {
      g = { key: String(start), start, label: weekLabel(start), papers: [] }
      by.set(start, g)
    }
    g.papers.push(p)
  }
  return [...by.values()].sort((a, b) => (order === 'old' ? a.start - b.start : b.start - a.start))
}

export interface SheetSubject {
  name: string
  average: number
  count: number
  /** The weakest chapter to start with, from Gap Maps; null when none is weak. */
  startWith: string | null
}

export interface Sheet {
  count: number
  first: number
  last: number
  average: number | null
  grade: string | null
  /** First four weeks against the last four, when the card spans five weeks or more. */
  trend: { from: number; to: number } | null
  subjects: SheetSubject[]
  nextSteps: { parts: { text: string; bold?: boolean }[] }[]
  atHome: string[]
}

type Pronoun = 'her' | 'his' | 'their'
export function pronounOf(gender: unknown): Pronoun {
  return gender === 'female' ? 'her' : gender === 'male' ? 'his' : 'their'
}

/**
 * What the report card says about the papers on it: one average and grade,
 * which way it went, every subject's average, and next steps, for the student
 * and for home, built from the weakest subjects and their weakest topics.
 */
export function sheetOf(
  selected: readonly Paper[],
  opts: { firstName: string; gender?: unknown; topicsFor?: (subject: string) => readonly Topic[] },
): Sheet | null {
  if (!selected.length) return null
  const days = selected.map((p) => p.day)
  const first = Math.min(...days)
  const last = Math.max(...days)
  const avg = averageOf(selected)
  let trend: Sheet['trend'] = null
  if (last - first >= 35) {
    const early = averageOf(selected.filter((p) => p.day < first + 28))
    const late = averageOf(selected.filter((p) => p.day > last - 28))
    if (early !== null && late !== null) trend = { from: Math.round(early), to: Math.round(late) }
  }

  const by = new Map<string, Paper[]>()
  for (const p of selected) by.set(p.subject, [...(by.get(p.subject) ?? []), p])
  const subjects: SheetSubject[] = [...by.entries()]
    .map(([name, ps]) => {
      const a = averageOf(ps)
      if (a === null) return null
      const weakest = opts.topicsFor ? needsOf(opts.topicsFor(name)).tried[0] : undefined
      return { name, average: Math.round(a), count: ps.length, startWith: weakest ? weakest.name : null }
    })
    .filter((s): s is SheetSubject => !!s)
    .sort((a, b) => a.average - b.average || a.name.localeCompare(b.name))

  const weak = subjects.filter((s) => s.average < 60).slice(0, 2)
  const best = subjects[subjects.length - 1]
  const nextSteps: Sheet['nextSteps'] = [
    ...weak.map((s) => ({
      parts: [
        { text: s.name, bold: true },
        { text: ` is at ${s.average}%.${s.startWith ? ` Start with ${s.startWith} in Gap Maps, then take a new quiz.` : ' Keep taking short quizzes on it.'}` },
      ],
    })),
    ...(best && best.average >= 70 && subjects.length > 1
      ? [{ parts: [{ text: best.name, bold: true }, { text: ` is the strongest at ${best.average}%. Short reviews will keep it there.` }] }]
      : []),
    ...(!weak.length ? [{ parts: [{ text: 'Nothing is falling behind. Keep a quiz or two a week in each subject.' }] }] : []),
  ]
  const who = opts.firstName || 'them'
  const pron = pronounOf(opts.gender)
  const atHome = [
    weak[0]
      ? `Ask ${who} to explain one ${weak[0].name} idea to you in ${pron} own words.`
      : `Ask ${who} to teach you one thing ${pron === 'their' ? 'they' : pron === 'her' ? 'she' : 'he'} learned this week.`,
    `Praise the effort: ${selected.length} ${selected.length === 1 ? 'quiz' : 'quizzes'} on this card.`,
  ]
  return {
    count: selected.length,
    first,
    last,
    average: avg === null ? null : Math.round(avg),
    grade: avg === null ? null : gradeOf(Math.round(avg)),
    trend,
    subjects,
    nextSteps,
    atHome,
  }
}

/** "8 Sep – 24 Nov 2026", or "24 Nov 2026" for one day. */
export function spanLabel(first: number, last: number): string {
  if (first === last) return fmtDayYear(first)
  return utc(first).getUTCFullYear() === utc(last).getUTCFullYear() ? `${fmtDay(first)} – ${fmtDayYear(last)}` : `${fmtDayYear(first)} – ${fmtDayYear(last)}`
}

/** The grade's colour family on screen: A, B, C or D. */
export const gradeFamily = (grade: string | null) => (grade ? grade[0] : 'D') as 'A' | 'B' | 'C' | 'D'

/** How well a single paper went, for the colour of its score. */
export const paperLevel = (pct: number): Level => (pct >= 70 ? 'strong' : pct >= 50 ? 'mid' : 'weak')
