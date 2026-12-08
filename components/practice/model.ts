/**
 * Practice's page model: the class's subjects and books as the builder shows
 * them, the order chips come in, Kana's one line, and the words on the paper's
 * option rows. Pure, so the rules are tested without a browser.
 */
import type { CatalogBook, CatalogChapter } from '@/lib/hooks/usePracticeCatalog'
import { familyFor, type FamilyName } from '@/lib/studylab/subjectFamily'
import type { Answers, Difficulty, PaperLine, PaperSettings, Style, Timer } from '@/lib/practice/paper'
import { partsLine } from '@/lib/practice/paper'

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
}): KanaSay {
  if (o.phase === 'writing') return { pose: 'think', line: ['Writing your questions now. ', { b: `About ${o.typicalSeconds} seconds.` }] }
  if (o.phase === 'ready') return { pose: 'celebrate', line: ['Done! ', { b: `${plural(o.marks, 'mark')}` }, ', ready when you are.'] }
  if (o.error) return { pose: 'concerned', line: ['That didn’t work. ', { b: 'Press Create to try again.' }] }
  if (o.way !== 'syllabus') return { pose: 'point', line: ['This way in opens soon. ', { b: 'From my syllabus' }, ' works now.'] }
  if (o.noBooks) return { pose: 'concerned', line: ['No books for this class yet. ', { b: 'Type a topic' }, ' will work soon.'] }
  if (o.nudge && !o.lines.length) return { pose: 'point', line: ['Tap a chapter first. ', { b: 'It goes on the paper.' }] }
  if (o.note) return { pose: 'point', line: ['A paper is one book, so I started ', { b: 'a new one' }, '.'] }
  if (!o.lines.length) {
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
