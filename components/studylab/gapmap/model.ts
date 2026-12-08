/**
 * Gap Maps' page model, on top of the rack (lib/studylab/rack.ts): which quiz is
 * "your last quiz", the chapters and sections it left gaps in, grouped by
 * subject, the word on a tile's label, and Kana's one line. Pure, so every rule
 * here is tested without a browser.
 */
import type { KanaPose } from '@/lib/studylab/kana/poses'
import type { SectionBand } from '@/lib/studylab/mastery-latest'
import type { ChapterState, RackChapter, RackPick, RackSection, RackTray } from '@/lib/studylab/rack'


// ── Labels ───────────────────────────────────────────────────────────────────

export type LabelTone = 'gap' | 'shaky' | 'solid' | 'fixed'
export interface TileLabel { text: string; tone: LabelTone }

/**
 * The worded label on a tile's corner. A gap counts its gaps ("2 gaps") when
 * the chapter is judged by its sections, and says "Gap" when it is judged as a
 * whole. A chapter nobody has tried carries no label.
 */
export function stateLabel(state: ChapterState, gapCount: number, whole: boolean): TileLabel | null {
  switch (state) {
    case 'gap':
      if (gapCount > 1) return { text: `${gapCount} gaps`, tone: 'gap' }
      return { text: gapCount === 1 && !whole ? '1 gap' : 'Gap', tone: 'gap' }
    case 'shaky': return { text: 'Shaky', tone: 'shaky' }
    case 'solid': return { text: 'Solid', tone: 'solid' }
    case 'gold': return { text: 'Fixed', tone: 'fixed' }
    default: return null
  }
}

/** Judged as one piece: a whole-chapter score, a chapter with no sections, or a typed topic. */
export const judgedWhole = (c: RackChapter) => !!c.wholeChapter || !c.hasSections || !!c.ownTopic

export const chapterTileLabel = (c: RackChapter): TileLabel | null => stateLabel(c.state, c.gapCount, judgedWhole(c))

/** The address of a chapter, opened on one of its sections when there is one to open on. */
export function chapterHref(topicId: number, subtopicId?: number | null): string {
  return `/studylab/gap-map?chapter=${topicId}${subtopicId ? `&section=${subtopicId}` : ''}`
}

// ── Quizzes ──────────────────────────────────────────────────────────────────

export interface QuizRef {
  id: string
  at: string | null
  /** The book it was on; null for a typed topic or a subject with no book. */
  bookId: number | null
  /** The subject bucket's name as the API gave it: the book, or the typed topic. */
  bucket: string
  topicIds: number[]
  subtopicIds: number[]
}

type Raw = Record<string, unknown>
const isObj = (v: unknown): v is Raw => !!v && typeof v === 'object' && !Array.isArray(v)
const ids = (v: unknown): number[] =>
  (Array.isArray(v) ? v : []).map((n) => Number(n)).filter((n) => Number.isInteger(n) && n > 0)
const timeOf = (iso: string | null) => {
  const t = iso ? Date.parse(iso) : NaN
  return Number.isNaN(t) ? 0 : t
}
const norm = (v: unknown) => String(v ?? '').trim().toLowerCase().replace(/\s+/g, ' ')

/** Every quiz the student has a result for, newest first, once each (a retaken quiz counts at its newest). */
export function quizzesOf(textbooks: readonly unknown[]): QuizRef[] {
  const all: QuizRef[] = []
  for (const book of Array.isArray(textbooks) ? textbooks : []) {
    if (!isObj(book)) continue
    const bookId = Number.isInteger(Number(book.id)) && Number(book.id) > 0 ? Number(book.id) : null
    const bucket = String(book.name ?? '').trim()
    for (const a of Array.isArray(book.assessments) ? book.assessments : []) {
      if (!isObj(a) || !a.id) continue
      all.push({
        id: String(a.id),
        at: a.created_at ? String(a.created_at) : null,
        bookId,
        bucket,
        topicIds: ids(a.topic_ids),
        subtopicIds: ids(a.subtopic_ids),
      })
    }
  }
  all.sort((x, y) => timeOf(y.at) - timeOf(x.at))
  // Once each, at the newest result, covering every chapter any of its results recorded.
  const byId = new Map<string, QuizRef>()
  for (const q of all) {
    const first = byId.get(q.id)
    if (!first) byId.set(q.id, { ...q, topicIds: [...q.topicIds], subtopicIds: [...q.subtopicIds] })
    else {
      for (const t of q.topicIds) if (!first.topicIds.includes(t)) first.topicIds.push(t)
      for (const s of q.subtopicIds) if (!first.subtopicIds.includes(s)) first.subtopicIds.push(s)
    }
  }
  return [...byId.values()]
}

/** The quiz a link asked for, or else the newest. Null when the link's quiz is not here. */
export function pickQuiz(textbooks: readonly unknown[], wanted?: string | null): QuizRef | null {
  const all = quizzesOf(textbooks)
  const id = String(wanted ?? '').trim()
  if (id) return all.find((q) => q.id === id) ?? null
  return all[0] ?? null
}

// ── One quiz's gaps, grouped by subject ──────────────────────────────────────

export interface QuizTile {
  chapter: RackChapter
  /** The sections this quiz covered; every section when it covered the chapter as a whole. */
  sections: RackSection[]
  whole: boolean
  state: ChapterState
  gapCount: number
  label: TileLabel | null
  /** The section the tile opens on: the quiz's lowest gap, else its lowest shaky one. */
  pick: RackSection | null
  href: string
  /** Its lowest score, which ranks it. */
  low: number | null
}

export interface QuizGroup {
  key: string
  subject: string
  level: string | null
  tiles: QuizTile[]
  gapCount: number
}

export interface QuizView {
  quiz: QuizRef
  groups: QuizGroup[]
  /** The quiz is on at least one chapter of the map. */
  placed: boolean
  /** It left no gaps and nothing shaky: the groups hold everything it covered. */
  clear: boolean
}

const RANK: Record<ChapterState, number> = { gap: 0, shaky: 1, gold: 2, solid: 3, none: 4 }

/** The same rule the rack uses for a chapter: a gap anywhere decides it, then gold, shaky, solid. */
function stateOf(bands: SectionBand[]): ChapterState {
  const tried = bands.filter((b) => b !== 'none')
  return tried.includes('gap') ? 'gap'
    : tried.includes('gold') ? 'gold'
    : tried.includes('shaky') ? 'shaky'
    : tried.includes('solid') ? 'solid' : 'none'
}

const lowestOf = (sections: RackSection[], band: SectionBand): RackSection | null =>
  sections
    .filter((s) => s.band === band && s.score !== null)
    .reduce<RackSection | null>((best, s) => (!best || (s.score as number) < (best.score as number) ? s : best), null)

function tileFor(chapter: RackChapter, covered: RackSection[] | null): QuizTile {
  const whole = covered === null
  const sections = covered ?? chapter.sections
  const state = whole ? chapter.state : stateOf(sections.map((s) => s.band))
  const gapCount = whole ? chapter.gapCount : sections.filter((s) => s.band === 'gap').length
  const pick = whole && chapter.wholeChapter ? null : lowestOf(sections, 'gap') ?? lowestOf(sections, 'shaky')
  const scores = (state === 'gap' ? sections.filter((s) => s.band === 'gap') : sections)
    .map((s) => s.score)
    .filter((n): n is number => n !== null)
  const low = chapter.wholeChapter && whole ? chapter.wholeChapter.score : scores.length ? Math.min(...scores) : null
  return {
    chapter, sections, whole, state, gapCount,
    label: stateLabel(state, gapCount, whole || judgedWhole(chapter)),
    pick,
    href: chapterHref(chapter.topicId, pick?.subtopicId),
    low,
  }
}

/**
 * The chapters one quiz covered, as they stand now, grouped by subject. Only
 * its gaps and shaky chapters show; a quiz that left neither shows everything
 * it covered, so the student still sees where it landed.
 *
 * A section the quiz asked about counts by itself, so a chapter's older gaps
 * elsewhere do not show as this quiz's. A chapter judged as a whole (no section
 * has enough answers yet), or a quiz on the whole chapter, counts as the chapter.
 * A typed topic is found by its name.
 */
export function quizView(trays: readonly RackTray[], quiz: QuizRef): QuizView {
  const topics = new Set(quiz.topicIds)
  const subs = new Set(quiz.subtopicIds)
  const found: { tray: RackTray; index: number; tiles: QuizTile[] }[] = []

  trays.forEach((tray, index) => {
    const tiles: QuizTile[] = []
    for (const chapter of tray.chapters) {
      if (chapter.ownTopic) {
        if (quiz.bookId === null && norm(chapter.bookName) === norm(quiz.bucket)) tiles.push(tileFor(chapter, null))
        continue
      }
      const hit = chapter.sections.filter((s) => s.subtopicId !== null && subs.has(s.subtopicId))
      if (hit.length === 0 && !topics.has(chapter.topicId)) continue
      tiles.push(tileFor(chapter, chapter.wholeChapter || hit.length === 0 ? null : hit))
    }
    if (tiles.length) found.push({ tray, index, tiles })
  })

  const placed = found.length > 0
  const work = (t: QuizTile) => t.state === 'gap' || t.state === 'shaky'
  const clear = placed && !found.some((g) => g.tiles.some(work))

  const groups: QuizGroup[] = found
    .map(({ tray, index, tiles }) => {
      const shown = (clear ? tiles : tiles.filter(work)).sort(
        (a, b) => RANK[a.state] - RANK[b.state] || (a.low ?? 101) - (b.low ?? 101) || a.chapter.order - b.chapter.order,
      )
      return { index, group: { key: tray.key, subject: tray.subject, level: tray.level, tiles: shown, gapCount: shown.reduce((n, t) => n + t.gapCount, 0) } }
    })
    .filter((g) => g.group.tiles.length > 0)
    .sort((a, b) => (b.group.gapCount > 0 ? 1 : 0) - (a.group.gapCount > 0 ? 1 : 0) || a.index - b.index)
    .map((g) => g.group)

  return { quiz, groups, placed, clear }
}

/**
 * Where "Let's fix it" goes from one quiz's gaps: the tile a link's focus names
 * (a finished quiz names its weakest topic), else the lowest gap, else the
 * lowest shaky one.
 */
export function quizFix(view: QuizView, focus?: string | null): { href: string; name: string } | null {
  const tiles = view.groups.flatMap((g) => g.tiles).filter((t) => t.state === 'gap' || t.state === 'shaky')
  if (tiles.length === 0) return null
  const f = norm(focus)
  if (f.length >= 3) {
    for (const t of tiles) {
      const s = t.sections.find((x) => (x.band === 'gap' || x.band === 'shaky') && norm(x.name) === f)
      if (s) return { href: chapterHref(t.chapter.topicId, s.subtopicId), name: s.name }
      if (norm(t.chapter.name) === f) return { href: t.href, name: t.pick?.name ?? t.chapter.name }
    }
  }
  const best = [...tiles].sort((a, b) => RANK[a.state] - RANK[b.state] || (a.low ?? 101) - (b.low ?? 101))[0]
  return { href: best.href, name: best.pick?.name ?? best.chapter.name }
}

// ── Kana's one line ──────────────────────────────────────────────────────────

export interface KanaLine {
  /** Plain words, a bold part (often a chapter's name), more plain words. */
  before: string
  strong: string
  after: string
  pose: KanaPose
  action: { label: string; href: string } | null
}

const line = (before: string, strong: string, after: string, pose: KanaPose, action: KanaLine['action'] = null): KanaLine =>
  ({ before, strong, after, pose, action })

/** Kana's line over one quiz's gaps: the newest quiz is "your last quiz"; an older one a link opened is "this quiz". */
export function quizLine(view: QuizView, fix: { href: string } | null, latest = true): KanaLine {
  if (view.clear) return latest ? line('', 'No gaps', ' from your last quiz.', 'celebrate') : line('', 'No gaps left', ' from this quiz.', 'celebrate')
  return line(latest ? 'These came from your last quiz. ' : 'These came from this quiz. ', 'Work on them.', '', 'point', fix ? { label: "Let's fix it", href: fix.href } : null)
}

/** Kana's line while a just-finished quiz's result is still being saved. */
export function waitLine(): KanaLine {
  return line('Saving your quiz. ', 'Your gaps show here in a moment.', '', 'think')
}

/** Kana's line while the class's books are still loading. */
export function loadingLine(): KanaLine {
  return line('One moment, ', "I'm finding your books.", '', 'think')
}

/** Kana's line over every subject. */
export function allLine(trays: readonly RackTray[], pick: RackPick | null, hasOtherResults: boolean): KanaLine {
  if (trays.length === 0) {
    return hasOtherResults
      ? line("Your quizzes aren't on chapters yet. ", 'Take one from a book.', '', 'wave', { label: 'Take a quiz', href: '/practice' })
      : line('Take a quiz and ', "I'll show you your gaps.", '', 'wave', { label: 'Take a quiz', href: '/practice' })
  }
  if (pick) {
    // Section names in the books can end in a full stop ("Add two 8-bit binary numbers."), which then
    // read ". , it's your lowest" inside the sentence.
    const name = (pick.section?.name ?? pick.chapter.name).trim().replace(/[.;:,]+$/, '')
    const n = trays.reduce((k, t) => k + t.gapCount, 0)
    return line(`You have ${n} ${n === 1 ? 'gap' : 'gaps'}. Let's start with `, name, ", it's your lowest.", 'point', { label: "Let's fix it", href: chapterHref(pick.chapter.topicId, pick.section?.subtopicId) })
  }
  if (!trays.some((t) => t.triedCount > 0)) return line('Nothing tried yet. ', 'Pick a chapter', ' to start.', 'wave')
  return line('', 'No gaps', ' right now. Pick something new to try.', 'celebrate')
}

// ── The chapter page, in the demo's words ───────────────────────────────────

/** A plate's stage is what you see: five levels of damage by score, from smashed (s0) to whole (s4). */
export type Stage = 'none' | 's0' | 's1' | 's2' | 's3' | 's4'
export function stageOf(score: number | null): Stage {
  if (score === null) return 'none'
  return score < 25 ? 's0' : score < 50 ? 's1' : score < 65 ? 's2' : score < 80 ? 's3' : 's4'
}

const pct = (n: number | null) => Math.round(n ?? 0)

/** What one plate shows: the section's own score, or for a chapter judged as a whole, the chapter's. */
export interface PlateFace {
  band: SectionBand
  score: number | null
  lowest: number | null
  stage: Stage
  /** The words under the plate's name, and their colour. */
  line: string
  tone: LabelTone | 'none'
}

export function plateFace(chapter: RackChapter, section: RackSection): PlateFace {
  const w = chapter.wholeChapter
  const band = w ? w.band : section.band
  const score = w ? w.score : section.score
  const lowest = w ? w.lowest : section.lowest
  const stage = stageOf(score)
  const pre = w ? 'Chapter quiz ' : ''
  const line =
    band === 'none' ? 'Not tried yet'
    : band === 'gold' ? `Fixed, ${pct(lowest)} → ${pct(score)}%`
    : `${pre}${pct(score)}%, ${band === 'gap' ? 'a gap' : band === 'solid' ? 'solid' : stage === 's3' ? 'nearly solid' : 'shaky'}`
  const tone: PlateFace['tone'] = band === 'gold' ? 'fixed' : band === 'none' ? 'none' : band
  return { band, score, lowest, stage, line, tone }
}

export interface SheetWords {
  /** Kana's line: plain words around one bold name. */
  before: string
  strong: string
  after: string
  /** Which of the two buttons is filled. They always sit in the same places: Teach me this, then Retake or Quiz me. */
  primary: 'teach' | 'second'
  /** The second button: Retake once the plate has a score, Quiz me before. */
  second: 'retake' | 'quiz'
}

/** Kana's ticket for the selected plate, as the demo words it. */
export function sheetWords(
  chapter: RackChapter,
  section: RackSection | null,
  cheer?: { name: string; next: RackSection | null } | null,
): SheetWords {
  const plate = section ?? chapter.sections[0] ?? null
  const face = plate ? plateFace(chapter, plate) : null
  const name = section ? section.name : chapter.name
  const second: SheetWords['second'] = face && face.score !== null ? 'retake' : 'quiz'
  if (cheer) {
    return cheer.next
      ? { before: 'Yes! ', strong: cheer.name, after: ` is whole, and it holds me. Next up, ${cheer.next.name}.`, primary: 'teach', second }
      : { before: 'Yes! ', strong: cheer.name, after: ` is whole, and it holds me. That's ${chapter.name} done.`, primary: 'second', second }
  }
  if (!face) return { before: "You haven't tried ", strong: name, after: ' yet. A short quiz shows me where you stand.', primary: 'second', second }
  const sc = pct(face.score)
  switch (face.band) {
    case 'gap':
      return { before: '', strong: name, after: ` is on ${sc}%. ${face.stage === 's0' ? "It's in pieces, and I can't even stand on it." : 'Too broken for me to stand on.'} Want me to teach it, then you retake it?`, primary: 'teach', second }
    case 'shaky':
      return { before: '', strong: name, after: ` is on ${sc}%. ${face.stage === 's2' ? 'It holds me, just. Retake it and close the crack?' : 'Nearly whole. One good retake should do it.'}`, primary: 'second', second }
    case 'gold':
      return { before: '', strong: name, after: ` went from ${pct(face.lowest)} to ${sc}%. Fixed, and solid underfoot.`, primary: 'second', second }
    case 'solid':
      return { before: '', strong: name, after: ` is solid, on ${sc}%. Nothing to fix here.`, primary: 'second', second }
    default:
      return { before: "You haven't tried ", strong: name, after: ' yet. A short quiz shows me where you stand.', primary: 'second', second }
  }
}

/**
 * The pinned note, "What I'll teach you": the selected section's name, and what
 * the lesson covers. A chapter judged as a whole lists its real section names;
 * a single section says plainly how the lesson goes. Nothing is made up about
 * the content.
 */
export function noteLines(chapter: RackChapter, section: RackSection | null): { heading: string; lines: string[] } {
  if (!section && chapter.hasSections) return { heading: chapter.name, lines: chapter.sections.slice(0, 3).map((s) => s.name) }
  const name = section?.name ?? chapter.name
  return { heading: name, lines: [`The key ideas in ${name}, one step at a time.`, 'Then a few quick questions to check it has stuck.'] }
}

/** "Last quiz 16 Nov", or "Last quiz 6 days ago" when it was this week. */
export function lastQuizLabel(chapter: RackChapter, now: Date = new Date()): string | null {
  const times = chapter.sections.map((s) => (s.lastAssessed ? Date.parse(s.lastAssessed) : NaN)).filter((t) => !Number.isNaN(t))
  if (times.length === 0) return null
  const at = new Date(Math.max(...times))
  const days = Math.floor((Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) - Date.UTC(at.getFullYear(), at.getMonth(), at.getDate())) / 86400000)
  if (days <= 0) return 'Last quiz today'
  if (days === 1) return 'Last quiz yesterday'
  if (days < 7) return `Last quiz ${days} days ago`
  return `Last quiz ${at.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}`
}

/** The chapter card's state word: its gaps in red, Fixed in green, or not tried yet. */
export function chapterStateWord(chapter: RackChapter): { text: string; tone: 'gap' | 'fixed' | 'none' } | null {
  if (chapter.state === 'gap') return { text: judgedWhole(chapter) || chapter.gapCount <= 1 ? 'A gap' : `${chapter.gapCount} gaps`, tone: 'gap' }
  if (chapter.state === 'gold') return { text: 'Fixed', tone: 'fixed' }
  if (chapter.state === 'none') return { text: 'Not tried yet', tone: 'none' }
  return null
}

// ── All subjects follows the saved class ────────────────────────────────────

/**
 * Splits trays by the saved class's books. Typed topics are not class books, so they stay in `mine`.
 * `other` has one entry per tray of another class's books: the subject (with its level) and how many sections were tried.
 */
export function splitByClass(
  trays: readonly RackTray[],
  classBookIds: ReadonlySet<number>,
): { mine: RackTray[]; other: { label: string; count: number }[]; otherTrays: RackTray[] } {
  const mine: RackTray[] = []
  const otherTrays: RackTray[] = []
  for (const t of trays) {
    const inClass = t.chapters.some((c) => c.ownTopic || classBookIds.has(c.textbookId))
    ;(inClass ? mine : otherTrays).push(t)
  }
  const other = otherTrays.map((t) => ({ label: `${t.subject}${t.level ? ` (${t.level})` : ''}`, count: t.triedCount }))
  return { mine, other, otherTrays }
}

/** The one quiet line about results on other classes' books. */
export function otherClassLine(other: readonly { label: string }[]): string {
  const names = other.slice(0, 2).map((o) => o.label)
  const rest = other.length - names.length
  return `You also have results from ${names.join(' and ')}${rest > 0 ? ` and ${rest} more` : ''}`
}

/** Where a tray lives once the class is split: with my class, with another's, or nowhere (not loaded yet). */
export function trayLocation(split: { mine: readonly RackTray[]; otherTrays: readonly RackTray[] }, key: string): 'mine' | 'other' | null {
  if (split.mine.some((t) => t.key === key)) return 'mine'
  if (split.otherTrays.some((t) => t.key === key)) return 'other'
  return null
}
