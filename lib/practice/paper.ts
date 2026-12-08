import type { ClassChoice } from '@/lib/student-class'
import { deriveGradeFromClassName } from '@/lib/school-class-options'
import { questionCountChoices } from '@/lib/quiz-builder'
import { buildTopicsPayload, isUsableNotes, isUsableTopic, normalizeNotes, normalizeTopic, type QuizScope } from '@/lib/quiz-topic'
import { PDF_TEXT_MAX_CHARS, pdfCanStartQuiz } from '@/lib/pdf-upload'

export type Style = 'practice' | 'exam'
export type Answers = 'mcq' | 'longform' | 'mixed' | 'interactive' | 'study_mixed'
export type Difficulty = 'beginner' | 'average' | 'intermediate' | 'advanced'
export type Timer = 'ai' | 15 | 30 | 45 | 60

export type PaperSettings = {
  style: Style
  count: number
  answers: Answers
  difficulty: Difficulty
  timer: Timer
}

export const DEFAULT_SETTINGS: PaperSettings = {
  style: 'practice',
  count: 10,
  answers: 'mcq',
  difficulty: 'average',
  timer: 'ai',
}

const STYLE_STRINGS: Record<Style, string> = {
  practice: 'Test Style (Textbooks)',
  exam: 'Exam Style (Past Papers)',
}

export function withStyle(s: PaperSettings, style: Style, remembered?: PaperSettings): PaperSettings {
  if (style === 'exam') {
    const allowed = questionCountChoices(STYLE_STRINGS.exam)
    const count = allowed.includes(s.count) ? s.count : Math.max(...allowed)
    return { ...s, style, count }
  }
  return {
    ...s,
    style,
    count: remembered?.count ?? (questionCountChoices(STYLE_STRINGS.practice).includes(s.count) ? s.count : DEFAULT_SETTINGS.count),
    answers: remembered?.answers ?? s.answers,
  }
}

export type PaperLine = {
  bookId: number
  subject: string
  chapterId: number
  chapterName: string
  art: string | null
  parts: { id: number; name: string }[] | 'whole'
  partCount: number
  /** A typed topic that matched one part of a chapter: that chapter's name (the line is named by the part). */
  partOf?: string
}

/**
 * A paper with no chapters on it: a typed topic the books don't have, pasted
 * notes or a PDF. The quiz is written from what the model knows, or from the
 * text, as FlowForm's "Quiz me on anything" does.
 */
export type CustomSource = {
  kind: 'topic' | 'notes' | 'pdf'
  topic?: string
  /** What /api/quiz-topic/scope made of it: a title, its subject and its parts. */
  scope?: QuizScope
  /** The parts picked from the scope; none means all of it. */
  areas?: string[]
  notes?: string
  pdf?: { filename: string; text: string; figures: unknown[] }
  /** "Anything to focus on?" for a PDF. */
  prompt?: string
}

export type Paper = { lines: PaperLine[]; settings: PaperSettings; custom?: CustomSource }

export function partsLine(line: PaperLine): string {
  if (line.partOf) return `Part of ${line.partOf}`
  if (line.parts === 'whole' || line.partCount === 0) return 'Whole chapter'
  return `${line.parts.length} of ${line.partCount} parts`
}

/** A PDF's name without its extension, as FlowForm names the quiz. */
export const pdfTitle = (filename: string) => filename.replace(/\.pdf$/i, '').trim() || 'My PDF'

/**
 * The fields FlowForm's custom path sends: the quiz's name (`subject`), its
 * topics, the broad subject as `subjectDomainHint`, and the text to write from.
 * Throws "Paper is empty" for a source that can't make a quiz.
 */
function customFields(c: CustomSource): Record<string, unknown> {
  const scope = c.scope
  const topicsFor = (name: string) => (scope ? buildTopicsPayload(scope, c.areas?.length ? c.areas : scope.focusAreas) : [name])
  const hint = scope ? { subjectDomainHint: scope.subject } : {}
  const none = { textbook_id: null, topic_ids: [], subtopic_ids: [] }

  if (c.kind === 'topic') {
    const typed = normalizeTopic(c.topic)
    if (!isUsableTopic(typed)) throw new Error('Paper is empty')
    const name = normalizeTopic(scope?.topic) || typed
    return { ...none, subject: name, topics: topicsFor(name), ...hint }
  }
  if (c.kind === 'notes') {
    if (!isUsableNotes(c.notes)) throw new Error('Paper is empty')
    const name = scope?.topic || 'My notes'
    return { ...none, subject: name, topics: topicsFor(name), ...hint, sourceText: normalizeNotes(c.notes), sourceName: name }
  }
  const pdf = c.pdf
  if (!pdf || !pdfCanStartQuiz({ text: pdf.text, figureCount: pdf.figures.length, prompt: c.prompt })) throw new Error('Paper is empty')
  const focus = String(c.prompt ?? '').trim()
  const name = pdfTitle(pdf.filename)
  return {
    ...none,
    subject: scope?.topic || name,
    topics: topicsFor(scope?.topic || name),
    ...hint,
    sourceText: (focus ? `Focus: ${focus}\n\n${pdf.text}` : pdf.text).slice(0, PDF_TEXT_MAX_CHARS),
    sourceName: name,
    sourceKind: 'pdf',
    sourceFigures: pdf.figures,
  }
}

export function addChapter(
  p: Paper,
  line: PaperLine,
): { paper: Paper; replaced: { subject: string; bookId: number } | null } {
  const current = p.lines[0]
  if (current && current.bookId !== line.bookId) {
    return { paper: { ...p, lines: [line] }, replaced: { subject: current.subject, bookId: current.bookId } }
  }
  const at = p.lines.findIndex(l => l.chapterId === line.chapterId)
  const lines = at >= 0 ? p.lines.map((l, i) => (i === at ? line : l)) : [...p.lines, line]
  return { paper: { ...p, lines }, replaced: null }
}

export function buildPayload(
  p: Paper,
  ctx: { userId: string; classChoice: ClassChoice; curriculumSlug: string; aiModel: string },
): Record<string, unknown> {
  const { settings, lines } = p
  const className = ctx.classChoice.className
  // The class stays on a custom paper too: a typed topic is still written for this class's level.
  const shared = {
    style: STYLE_STRINGS[settings.style],
    ...(settings.style === 'exam' ? {} : { questionType: settings.answers }),
    difficultyLevel: settings.difficulty,
    count: settings.count,
    customTime: settings.timer === 'ai' ? null : settings.timer,
    curriculum: ctx.curriculumSlug,
    class_name: className,
    className,
    grade: deriveGradeFromClassName(className),
    user_id: ctx.userId,
    aiModel: ctx.aiModel,
  }
  if (p.custom) return { ...shared, ...customFields(p.custom) }

  const first = lines[0]
  if (!first) throw new Error('Paper is empty')
  const subtopicIds: number[] = []
  for (const l of lines) {
    if (l.parts !== 'whole') for (const part of l.parts) subtopicIds.push(part.id)
  }
  return {
    ...shared,
    textbook_id: first.bookId,
    topic_ids: lines.map(l => l.chapterId),
    subtopic_ids: subtopicIds,
    topics: lines.map(l => l.chapterName),
    subject: first.subject,
  }
}
