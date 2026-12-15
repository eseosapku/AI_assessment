/**
 * Practice's page model: the class's subjects and books as the builder shows
 * them, the order chips come in, Kana's one line, and the words on the paper's
 * option rows. Pure, so the rules are tested without a browser.
 */
import type { CatalogBook, CatalogChapter } from '@/lib/hooks/usePracticeCatalog'
import type { TileLabel } from '@/components/studylab/gapmap/model'
import type { TopicMatch } from '@/app/api/quiz-topic/match/route'
import { familyFor, type FamilyName } from '@/lib/studylab/subjectFamily'
import type { Answers, Difficulty, PaperLine, PaperSettings, Style, Timer } from '@/lib/practice/paper'
import { partsLine } from '@/lib/practice/paper'
import { tidyChapterName, tidySubject } from '@/lib/practice/names'
import { CURRICULUM_REGISTRY, isExamPrepCurriculumNumeric } from '@/lib/curriculum-registry'
import { assignmentBucket, assignmentDisplayTitle, type AssignmentBucket } from '@/lib/classroom-assignments'

export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

// ── Subjects ────────────────────────────────────────────────────────────────

export const GROUPS = ['Sciences', 'Mathematics', 'Languages', 'Humanities', 'Technology', 'Business', 'Arts and skills', 'Other'] as const

const GROUP_RULES: [RegExp, (typeof GROUPS)[number]][] = [
  [/\b(computer|computing|ict|digital|information|programming|coding)\b/, 'Technology'],
  [/\bmath/, 'Mathematics'],
  [/\b(account\w*|business|econom\w*|commerce|entrepreneur\w*|marketing|taxation|finance|book-?keeping)\b/, 'Business'],
  [/\b(biology|chemistry|physics|science\w*|environmental|agricultur\w*|health)\b/, 'Sciences'],
  [/\b(english|french|german|spanish|portuguese|arabic|chinese|language\w*|literature|hausa|igbo|yoruba|kinyarwanda|swahili|kiswahili|latin)\b/, 'Languages'],
  [/\b(geography|history|government|citizenship|civic\w*|religio\w*|christian|islamic|general studies|psychology|social|politic\w*)\b/, 'Humanities'],
  [/\b(music|art|arts|drawing|design|trade|fashion|beauty|craft|food|nutrition|home)\b/, 'Arts and skills'],
]

export function subjectGroup(subject: string): (typeof GROUPS)[number] {
  const t = subject.toLowerCase()
  for (const [re, g] of GROUP_RULES) if (re.test(t)) return g
  return 'Other'
}

export type Subject = {
  key: string
  name: string
  group: (typeof GROUPS)[number]
  family: FamilyName
  books: CatalogBook[]
  chapters: number
  /** Chapters with a gap, each name once (a workbook and a coursebook share chapters). */
  gaps: number
  /** Chapters with any result. */
  tried: number
}

export const subjectKey = (name: string) => name.trim().toLowerCase()

export function subjectsOf(books: CatalogBook[]): Subject[] {
  const map = new Map<string, Subject>()
  for (const b of books) {
    const key = subjectKey(b.subject)
    const s = map.get(key) ?? { key, name: b.subject, group: subjectGroup(b.subject), family: familyFor(b.subject).name, books: [], chapters: 0, gaps: 0, tried: 0 }
    s.books.push(b)
    s.chapters += b.chapters.length
    map.set(key, s)
  }
  for (const s of map.values()) {
    const all = s.books.flatMap((b) => b.chapters)
    s.gaps = new Set(all.filter((c) => c.gap).map((c) => c.name.toLowerCase())).size
    s.tried = new Set(all.filter((c) => c.label).map((c) => c.name.toLowerCase())).size
  }
  return [...map.values()].sort((a, b) => GROUPS.indexOf(a.group) - GROUPS.indexOf(b.group) || a.name.localeCompare(b.name))
}

/** The subjects with the most results first; then the student's own subjects; then the class's order. */
export function topSubjects(subjects: Subject[], profile: readonly string[] = [], n = 3): string[] {
  const mine = profile.map((p) => p.toLowerCase())
  const isMine = (s: Subject) => mine.some((m) => m && (s.key.includes(m) || m.includes(s.key)))
  return subjects
    .map((s, i) => ({ s, i }))
    .sort((a, b) => b.s.tried - a.s.tried || Number(isMine(b.s)) - Number(isMine(a.s)) || a.i - b.i)
    .slice(0, n)
    .map((x) => x.s.key)
}

// ── Books ───────────────────────────────────────────────────────────────────

export type BookWord = 'workbook' | 'coursebook' | 'revision guide' | 'student book' | 'textbook'

export function bookWord(book: { title: string }): BookWord {
  const t = book.title.toLowerCase()
  if (/workbook/.test(t)) return 'workbook'
  if (/revision guide/.test(t)) return 'revision guide'
  if (/student book/.test(t)) return 'student book'
  if (/course ?book/.test(t)) return 'coursebook'
  return 'textbook'
}

/** The book's quiet name beside its subject: "Workbook", "Coursebook · David Sang". Empty when the title is only the subject. */
export function bookLabel(book: { title: string; subject: string }): string {
  const title = book.title.trim()
  const subject = book.subject.trim()
  let rest = title.toLowerCase().startsWith(subject.toLowerCase()) ? title.slice(subject.length) : title
  rest = rest.replace(/^[\s·\-–—:,]+/, '').trim()
  return rest ? rest.charAt(0).toUpperCase() + rest.slice(1) : ''
}

/** A label for a book among its subject's books, never empty. */
export function bookChipLabel(book: CatalogBook): string {
  const l = bookLabel(book)
  if (l) return l
  const w = bookWord(book)
  return w.charAt(0).toUpperCase() + w.slice(1)
}

/** "Grade 10 · from your Biology textbook", or the book's own name when the subject has several. */
export function paperMeta(className: string, book: CatalogBook, many: boolean): string {
  if (!many) return `${className} · from your ${book.subject} ${bookWord(book)}`
  const l = bookChipLabel(book)
  return `${className} · ${book.subject} ${l.charAt(0).toLowerCase()}${l.slice(1)}`
}

// ── Chapters ────────────────────────────────────────────────────────────────

const RANK: Record<string, number> = { gap: 0, shaky: 1, none: 2, solid: 3, fixed: 3 }
export const toneOf = (c: CatalogChapter) => c.label?.tone ?? 'none'

/** Gaps, then shaky, then untested, then the rest; book order inside each. */
export function gapsFirst(chapters: CatalogChapter[]): CatalogChapter[] {
  return chapters.map((c, i) => ({ c, i })).sort((a, b) => RANK[toneOf(a.c)] - RANK[toneOf(b.c)] || a.i - b.i).map((x) => x.c)
}

/** "Mix my gaps": up to five of the book's gaps, or its shaky chapters when it has none. */
export function mixPicks(book: CatalogBook, max = 5): CatalogChapter[] {
  const gaps = book.chapters.filter((c) => c.gap)
  return (gaps.length ? gaps : book.chapters.filter((c) => toneOf(c) === 'shaky')).slice(0, max)
}

/**
 * A first check on a book: up to `max` chapters spread evenly from its first to its last,
 * so ten questions touch the whole book rather than its opening chapters.
 */
export function spreadPicks<T>(chapters: T[], max = 5): T[] {
  const n = chapters.length
  if (n <= max) return [...chapters]
  if (max <= 1) return chapters.slice(0, Math.max(0, max))
  const at = new Set<number>()
  for (let i = 0; i < max; i++) at.add(Math.round((i * (n - 1)) / (max - 1)))
  return [...at].sort((a, b) => a - b).map((i) => chapters[i])
}

/** The subject's book to mix from: the one with the most gaps. */
export function mixBook(subject: Subject): CatalogBook | null {
  return [...subject.books].sort((a, b) => b.chapters.filter((c) => c.gap).length - a.chapters.filter((c) => c.gap).length)[0] ?? null
}

export type Hit = { book: CatalogBook; chapter: CatalogChapter }

/** Chapters across every book whose name has the words typed, names that start with them first. */
export function findChapters(books: CatalogBook[], q: string, limit = 30): Hit[] {
  const query = q.trim().toLowerCase()
  if (!query) return []
  const seen = new Set<string>()
  const hits: (Hit & { score: number })[] = []
  for (const book of books) {
    for (const chapter of book.chapters) {
      const name = chapter.name.toLowerCase()
      const at = name.indexOf(query)
      if (at < 0) continue
      const key = `${subjectKey(book.subject)}|${name}`
      if (seen.has(key)) continue
      seen.add(key)
      hits.push({ book, chapter, score: at === 0 ? 0 : 1 })
    }
  }
  return hits.sort((a, b) => a.score - b.score).slice(0, limit).map(({ book, chapter }) => ({ book, chapter }))
}

// ── Type a topic ────────────────────────────────────────────────────────────

/** One place a typed topic was found: a chapter, or one part of a chapter. */
export type TopicHit = {
  key: string
  bookId: number
  subject: string
  chapterId: number
  /** The line's name: the chapter's, or the part's when the match was a part. */
  chapterName: string
  part: { id: number; name: string } | null
  partOf?: string
  art: string | null
  tone: ReturnType<typeof toneOf>
  label: TileLabel | null
  /** In this class's own books. */
  mine: boolean
  /** Another curriculum's name ("Cambridge IGCSE"), for a book outside the class. */
  from: string
}

/** Where a hit is, under its name: "Biology · Workbook", "Part of Plant nutrition · Biology", "Cambridge IGCSE · Biology". */
export function hitWhere(h: TopicHit, books: CatalogBook[]): string {
  const book = books.find((b) => b.id === h.bookId)
  const many = book ? books.filter((b) => subjectKey(b.subject) === subjectKey(book.subject)).length > 1 : false
  const subject = book && many ? `${h.subject} · ${bookChipLabel(book)}` : h.subject
  if (h.partOf) return `Part of ${h.partOf} · ${subject}`
  return h.mine ? subject : `${h.from} · ${subject}`
}

/**
 * What a typed topic matches: chapters of the class's own books by name first
 * (instant, with their pictures and states), then what /api/quiz-topic/match
 * found by shared words, parts of chapters included. Books outside the class
 * come last, at most three. Each chapter or part once.
 */
/** Does the phrase start a word of the name ("react" in "Rates of reaction"), or is it a whole word ("heart" in "The heart")? Never the middle of one ("ions" in "Equations"). */
export function startsAWord(name: string, q: string): boolean {
  const t = q.trim().toLowerCase().replace(/\s+/g, ' ')
  if (!t) return false
  const esc = t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return new RegExp(`(?:^|[^\\p{L}\\p{N}])${esc}`, 'u').test(name.toLowerCase())
}

/**
 * The match that goes on the paper by itself: the first in the class's own
 * books whose name the phrase starts a word of, once three letters are in.
 * A hit in the middle of a word stays in the list but is only ever picked by hand.
 */
export function autoPick(hits: TopicHit[], typed: string): TopicHit | null {
  if (typed.trim().length < 3) return null
  return hits.find((h) => h.mine && startsAWord(h.chapterName, typed)) ?? null
}

/** While a quiz is written or waiting to start, the paper shows what was sent, not what the page has become since. */
export function paperShown<T>(live: T, sent: T | null, phase: 'idle' | 'writing' | 'ready'): T {
  return phase !== 'idle' && sent ? sent : live
}

/** A chapter of the class's own books, as a hit. */
export const chapterHit = (book: CatalogBook, chapter: CatalogChapter): TopicHit => ({
  key: `${chapter.id}|`, bookId: book.id, subject: book.subject, chapterId: chapter.id, chapterName: chapter.name,
  part: null, art: chapter.art, tone: toneOf(chapter), label: chapter.label, mine: true, from: '',
})

/** The paper's line for a hit: the chapter, or the one part that matched. */
export const hitLine = (h: TopicHit): PaperLine => ({
  bookId: h.bookId, subject: h.subject, chapterId: h.chapterId, chapterName: h.chapterName, art: h.art,
  parts: h.part ? [h.part] : 'whole', partCount: 0, ...(h.partOf ? { partOf: h.partOf } : {}),
})

const isExamPrepLabel = (label: string) => Object.values(CURRICULUM_REGISTRY).some((c) => c.label === label && isExamPrepCurriculumNumeric(c.numeric))

export function topicHits(books: CatalogBook[], q: string, server: TopicMatch[], limit = 6): TopicHit[] {
  const out: TopicHit[] = []
  const seen = new Set<string>()
  const add = (h: TopicHit) => {
    if (seen.has(h.key)) return
    seen.add(h.key)
    out.push(h)
  }
  const chapterIn = (bookId: number, id: number) => books.find((b) => b.id === bookId)?.chapters.find((c) => c.id === id) ?? null
  for (const { book, chapter } of findChapters(books, q, limit)) add(chapterHit(book, chapter))
  const others: TopicHit[] = []
  for (const m of server) {
    const book = books.find((b) => b.id === m.textbookId) ?? null
    const subject = book?.subject ?? tidySubject(m.textbookName)
    const isPart = m.kind === 'subtopic' && Number(m.parentTopicId) > 0
    const chapterId = isPart ? Number(m.parentTopicId) : m.id
    const chapter = book ? chapterIn(book.id, chapterId) : null
    const h: TopicHit = {
      key: `${chapterId}|${isPart ? m.id : ''}`,
      bookId: m.textbookId,
      subject,
      chapterId,
      chapterName: isPart ? m.name.trim() : chapter?.name ?? tidyChapterName(m.name).name,
      part: isPart ? { id: m.id, name: m.name.trim() } : null,
      ...(isPart ? { partOf: chapter?.name ?? tidyChapterName(m.parentTopicName ?? '').name } : {}),
      art: chapter?.art ?? null,
      tone: chapter ? toneOf(chapter) : 'none',
      label: chapter?.label ?? null,
      mine: !!book,
      from: book ? '' : m.curriculumLabel,
    }
    if (h.mine) add(h)
    else if (!isExamPrepLabel(m.curriculumLabel)) others.push(h) // WAEC and JAMB books are Nigeria-only; the generator refuses them elsewhere
  }
  others.slice(0, 3).forEach(add)
  return out.slice(0, limit)
}

/** The class's gaps across its books, each chapter name once; or, with none, the chapters of `lead` (the book the syllabus opens on). */
export function sideChapters(books: CatalogBook[], lead: CatalogBook | null = null, max = 7): { gaps: boolean; list: Hit[] } {
  const seen = new Set<string>()
  const gaps: Hit[] = []
  for (const book of books) {
    for (const chapter of book.chapters) {
      const k = `${subjectKey(book.subject)}|${chapter.name.toLowerCase()}`
      if (!chapter.gap || seen.has(k)) continue
      seen.add(k)
      gaps.push({ book, chapter })
    }
  }
  if (gaps.length) return { gaps: true, list: gaps.slice(0, max) }
  const first = lead ?? books[0]
  return { gaps: false, list: first ? first.chapters.slice(0, max).map((chapter) => ({ book: first, chapter })) : [] }
}

// ── Class work ──────────────────────────────────────────────────────────────

export type Work = {
  id: string
  title: string
  subject: string
  topics: string[]
  count: number
  classroom: string | null
  deadline: string | null
  status: 'pending' | 'started' | 'completed'
  resultId: string | null
  completedAt: string | null
  bucket: AssignmentBucket
  /** The deadline passed before it was done. */
  closed: boolean
  canStart: boolean
}

function topicList(raw: unknown): string[] {
  let v = raw
  if (typeof raw === 'string') {
    try { v = JSON.parse(raw) } catch { return raw.trim() ? [raw.trim()] : [] }
  }
  return Array.isArray(v) ? v.map((t) => String(t ?? '').trim()).filter(Boolean) : []
}

const time = (s: string | null) => (s ? new Date(s).getTime() : NaN)

/**
 * /api/assignments/student's rows as the page shows them: open (started or
 * overdue), then upcoming, then done. Startable work first, soonest due first;
 * done work, the latest first. Start follows the classroom page's rule.
 */
export function classWork(rows: unknown[], now = Date.now()): Work[] {
  const BUCKETS: AssignmentBucket[] = ['open', 'upcoming', 'finished']
  const list = rows.map((raw): Work => {
    const r = (raw ?? {}) as Record<string, any>
    const a = (r.assignment ?? {}) as Record<string, any>
    const status = r.status === 'completed' || r.status === 'started' ? r.status : 'pending'
    const deadline = a.deadline ? String(a.deadline) : null
    const expired = Number.isFinite(time(deadline)) && time(deadline) < now
    const attemptsLeft = Math.max(Number(a.max_attempts ?? 1) - Number(r.attempt_count ?? 0), 0)
    return {
      id: String(a.id ?? ''),
      title: assignmentDisplayTitle(a.title, a.subject),
      subject: String(a.subject ?? '').trim(),
      topics: topicList(a.topics),
      count: Number(a.question_count) || 0,
      classroom: a.classroom_name ? String(a.classroom_name) : null,
      deadline,
      status,
      resultId: r.result_id ? String(r.result_id) : null,
      completedAt: r.completed_at ? String(r.completed_at) : null,
      bucket: assignmentBucket(status, deadline, now),
      closed: expired && status !== 'completed',
      canStart: status !== 'completed' && attemptsLeft > 0 && !expired,
    }
  }).filter((w) => w.id)
  const soon = (a: Work, b: Work) => (Number.isFinite(time(a.deadline)) ? time(a.deadline) : Infinity) - (Number.isFinite(time(b.deadline)) ? time(b.deadline) : Infinity)
  return list.sort((a, b) =>
    BUCKETS.indexOf(a.bucket) - BUCKETS.indexOf(b.bucket) ||
    (a.bucket === 'finished' ? (time(b.completedAt) || 0) - (time(a.completedAt) || 0) : Number(b.canStart) - Number(a.canStart) || soon(a, b)),
  )
}

/** "today", "tomorrow" or "Fri 11 Dec"; null with no deadline. */
export function dueWords(deadline: string | null, now = Date.now()): string | null {
  if (!deadline) return null
  const d = new Date(deadline)
  if (!Number.isFinite(d.getTime())) return null
  const day = (t: Date) => new Date(t.getFullYear(), t.getMonth(), t.getDate()).getTime()
  const diff = Math.round((day(d) - day(new Date(now))) / 86_400_000)
  if (diff === 0) return 'today'
  if (diff === 1) return 'tomorrow'
  return d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }).replace(',', '')
}

// ── The paper's option rows ─────────────────────────────────────────────────

export const STYLE_NAME: Record<Style, string> = { practice: 'Practice', exam: 'Exam' }
export const STYLE_HINT: Record<Style, string> = { practice: 'One answer at a time', exam: 'A real paper with parts (a), (b), (c)' }
export const ANSWER_NAME: Record<Answers, string> = { mcq: 'Multiple choice', longform: 'Written', mixed: 'Mixed', interactive: 'Hands-on', study_mixed: 'Hands-on mix' }
export const ANSWER_HINT: Record<Answers, string> = {
  mcq: 'Four options, marked straight away',
  longform: 'Written answers, marked by points',
  mixed: 'About 60% multiple choice',
  interactive: 'Drag, match, sort and fill in',
  study_mixed: 'Half multiple choice, half hands-on',
}
export const DIFF_NAME: Record<Difficulty, string> = { beginner: 'Beginner', average: 'Average', intermediate: 'Intermediate', advanced: 'Advanced' }
export const DIFF_HINT: Record<Difficulty, string> = {
  beginner: 'Recall facts and define terms',
  average: 'Explain ideas, solve routine problems',
  intermediate: 'Use ideas in new situations',
  advanced: 'Justify, critique and design',
}
export const TIMERS: Timer[] = ['ai', 15, 30, 45, 60]
export const timerName = (t: Timer) => (t === 'ai' ? 'Set by AI' : t === 60 ? '60 min' : String(t))
export const timerHint = (t: Timer) => (t === 'ai' ? 'Fits the questions it writes' : `${t} minutes for the whole paper`)

export function countHint(style: Style, c: number): string {
  if (style === 'exam') return `${c * 2}–${c * 3} parts · about ${c * 4}–${c * 9} min`
  return ({ 10: 'about 15 min', 20: 'about 30 min', 40: 'about 60 min' } as Record<number, string>)[c] ?? ''
}

/** The settings in a few words, for the writing and ready states. */
export function settingsWords(s: PaperSettings): string {
  return [
    s.style === 'exam' ? `${s.count} exam questions` : `${s.count} practice questions`,
    ...(s.style === 'exam' ? [] : [ANSWER_NAME[s.answers]]),
    DIFF_NAME[s.difficulty],
    s.timer === 'ai' ? 'Timer set by AI' : `${s.timer} min`,
  ].join(' · ')
}

// ── A written quiz ──────────────────────────────────────────────────────────

export type QuizSummary = { questions: number; marks: number; minutes: number | null; parts: boolean }

export function summarise(data: unknown, s: PaperSettings): QuizSummary {
  const qs = Array.isArray((data as { questions?: unknown[] } | null)?.questions) ? ((data as { questions: unknown[] }).questions) : []
  const marks = qs.reduce<number>((t, q) => t + (Number((q as { marks?: unknown })?.marks) || 1), 0)
  const est = Number((data as { estimated_time?: unknown } | null)?.estimated_time)
  const minutes = s.timer !== 'ai' ? s.timer : Number.isFinite(est) && est > 0 ? Math.round(est) : null
  return { questions: qs.length, marks, minutes, parts: s.style === 'exam' }
}

// ── Kana's one line ─────────────────────────────────────────────────────────

/** A line is plain text with bold runs: ["Tap a chapter to put it ", { b: "on your paper" }, "."]. */
export type Line = (string | { b: string })[]
export type KanaSay = { pose: 'happy' | 'point' | 'think' | 'celebrate' | 'concerned' | 'wave'; line: Line }

/** What Kana needs from the way in that is open, when it is not the syllabus. */
export type WaySay =
  | { way: 'type'; q: string; pick: { name: string; subject: string; mine: boolean; from: string } | null; scope: { topic: string; areas: number; picked: string[] } | null }
  | { way: 'notes'; len: number; pdf: { figures: number } | null; busy: boolean; error: boolean }
  | { way: 'past' }
  | { way: 'class'; loading: boolean; classes: number; work: number; toDo: number; pick: { title: string; due: string | null; closed: boolean } | null }

function wayLine(o: WaySay, nudge: boolean): KanaSay {
  if (o.way === 'type') {
    // Too short, or no letters ("??"): not a topic yet (lib/quiz-topic's isUsableTopic).
    const empty = o.q.trim().length < 2 || !/\p{L}/u.test(o.q)
    if (nudge && empty) return { pose: 'point', line: ['Type a topic first. ', { b: 'Anything you’re studying.' }] }
    if (empty) return { pose: 'point', line: ['Type any topic. ', { b: 'I’ll find it in your books.' }] }
    if (o.pick) {
      return o.pick.mine
        ? { pose: 'happy', line: [{ b: o.pick.name }, ` is in your ${o.pick.subject} book.`] }
        : { pose: 'happy', line: [{ b: o.pick.name }, ` is in a ${o.pick.from} ${o.pick.subject} book.`] }
    }
    const s = o.scope
    if (s && s.picked.length === 1) return { pose: 'happy', line: [{ b: s.picked[0] }, ' it is. Create when you’re ready.'] }
    if (s && s.picked.length > 1) return { pose: 'happy', line: [{ b: `${s.picked.length} parts` }, ` of ${s.topic}. Create when you’re ready.`] }
    if (s && s.areas >= 2) return { pose: 'point', line: ['That’s big. ', { b: 'Which part?' }] }
    return { pose: 'happy', line: ['Not in your books, ', { b: 'but that’s fine.' }] }
  }
  if (o.way === 'notes') {
    if (o.busy) return { pose: 'think', line: ['Reading your PDF. ', { b: 'One moment.' }] }
    if (o.error) return { pose: 'concerned', line: ['That PDF didn’t open. ', { b: 'Try another one.' }] }
    if (o.pdf) {
      return o.pdf.figures > 0
        ? { pose: 'happy', line: ['Got your PDF. Its pictures can sit ', { b: 'beside the questions' }, '.'] }
        : { pose: 'happy', line: ['Got your PDF. ', { b: 'Questions come from it.' }] }
    }
    if (nudge && o.len < 120) return { pose: 'point', line: ['Paste at least ', { b: '120 characters' }, ', or drop a PDF.'] }
    if (!o.len) return { pose: 'point', line: ['Paste notes or drop a PDF. ', { b: 'I’ll write from them.' }] }
    if (o.len < 120) return { pose: 'point', line: ['A bit more, please: ', { b: `${120 - o.len} more characters` }, '.'] }
    return { pose: 'happy', line: ['Got your notes. ', { b: 'Questions come from them.' }] }
  }
  if (o.way === 'past') return { pose: 'point', line: ['Past papers build their own paper. ', { b: 'Pick one on the left.' }] }
  if (o.loading) return { pose: 'think', line: ['Looking for your ', { b: 'class work' }, '.'] }
  if (!o.classes && !o.work) return { pose: 'point', line: ['Join a class to see ', { b: 'its work here' }, '.'] }
  if (!o.work) return { pose: 'happy', line: ['No class work yet. ', { b: 'Nothing to do here.' }] }
  const p = o.pick
  if (!p && !o.toDo) return { pose: 'happy', line: ['Nothing to start right now. ', { b: 'You’re up to date.' }] }
  if (!p) return { pose: 'point', line: ['Pick a piece of ', { b: 'class work' }, ' to start it.'] }
  if (p.closed) return { pose: 'concerned', line: ['The deadline for ', { b: p.title }, ' has passed.'] }
  return p.due ? { pose: 'point', line: [{ b: p.title }, ` is due ${p.due}.`] } : { pose: 'point', line: [{ b: p.title }, ' has no due date.'] }
}

export function kanaLine(o: {
  way: string
  phase: 'idle' | 'writing' | 'ready'
  lines: PaperLine[]
  open: PaperLine | null
  note: string | null
  nudge: boolean
  error: string | null
  firstName: string
  hasResults: boolean
  typicalSeconds: number
  marks: number
  noBooks: boolean
  /** The way in that is open, when it is not the syllabus. */
  other?: WaySay
  /** A class change took the old books' chapters off the paper. */
  cleared?: boolean
  /** The class borrowed just for this quiz, as a label; none when it is the student's own. */
  borrowed?: string | null
}): KanaSay {
  if (o.phase === 'writing') return { pose: 'think', line: ['Writing your questions now. ', { b: `About ${o.typicalSeconds} seconds.` }] }
  if (o.phase === 'ready') return { pose: 'celebrate', line: ['Done! ', { b: `${plural(o.marks, 'mark')}` }, ', ready when you are.'] }
  if (o.error) return { pose: 'concerned', line: ['That didn’t work. ', { b: 'Press Create to try again.' }] }
  if (o.way !== 'syllabus' && o.other) return wayLine(o.other, o.nudge)
  if (o.noBooks) return { pose: 'concerned', line: ['No books for this class yet. ', { b: 'Type a topic' }, ' works for anything.'] }
  if (o.nudge && !o.lines.length) return { pose: 'point', line: ['Tap a chapter first. ', { b: 'It goes on the paper.' }] }
  if (o.note) return { pose: 'point', line: ['A paper is one book, so I started ', { b: 'a new one' }, '.'] }
  if (!o.lines.length) {
    if (o.cleared) return { pose: 'point', line: ['New class, new books, ', { b: 'so I cleared your paper' }, '.'] }
    if (o.borrowed) return { pose: 'point', line: ['Just for this quiz: your ', { b: `${o.borrowed} books` }, '. Tap a chapter to start.'] }
    return o.hasResults
      ? { pose: 'point', line: ['Tap a chapter to put it ', { b: 'on your paper' }, '.'] }
      : { pose: 'wave', line: [`Hi ${o.firstName}! `, { b: 'Tap a chapter' }, ' and I’ll write the paper.'] }
  }
  const open = o.open
  if (open && open.partCount > 0) {
    return open.parts === 'whole'
      ? { pose: 'point', line: [{ b: `All of ${open.chapterName}` }, ' is on. Pick parts to narrow it.'] }
      : { pose: 'point', line: [{ b: partsLine(open) }, ` of ${open.chapterName}. Create when you’re ready.`] }
  }
  if (o.lines.length === 1) return { pose: 'happy', line: [{ b: o.lines[0].chapterName }, ' is on. Add more, or ', { b: 'Create' }, '.'] }
  return { pose: 'happy', line: [{ b: plural(o.lines.length, 'chapter') }, ' on your paper. Create when you’re ready.'] }
}
