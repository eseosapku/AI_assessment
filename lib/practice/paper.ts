import type { ClassChoice } from '@/lib/student-class'
import { deriveGradeFromClassName } from '@/lib/school-class-options'
import { questionCountChoices } from '@/lib/quiz-builder'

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
}

export type Paper = { lines: PaperLine[]; settings: PaperSettings }

export function partsLine(line: PaperLine): string {
  if (line.parts === 'whole' || line.partCount === 0) return 'Whole chapter'
  return `${line.parts.length} of ${line.partCount} parts`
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
  const first = lines[0]
  if (!first) throw new Error('Paper is empty')
  const className = ctx.classChoice.className
  const subtopicIds: number[] = []
  for (const l of lines) {
    if (l.parts !== 'whole') for (const part of l.parts) subtopicIds.push(part.id)
  }
  return {
    style: STYLE_STRINGS[settings.style],
    ...(settings.style === 'exam' ? {} : { questionType: settings.answers }),
    difficultyLevel: settings.difficulty,
    count: settings.count,
    customTime: settings.timer === 'ai' ? null : settings.timer,
    textbook_id: first.bookId,
    topic_ids: lines.map(l => l.chapterId),
    subtopic_ids: subtopicIds,
    topics: lines.map(l => l.chapterName),
    subject: first.subject,
    curriculum: ctx.curriculumSlug,
    class_name: className,
    className,
    grade: deriveGradeFromClassName(className),
    user_id: ctx.userId,
    aiModel: ctx.aiModel,
  }
}
