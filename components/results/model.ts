/**
 * The results page's data, normalised once so the page draws the same way
 * wherever the attempt came from: a saved result loaded from
 * `/api/results/[id]`, or the attempt the quiz page still holds in memory the
 * moment it is submitted (before the offline queue has saved it anywhere).
 *
 * Pure: no React, no network, no storage.
 */

import { gradeInteractiveQuestion } from '@/lib/grade-interactive'
import {
  UNLABELLED_AREA,
  creditFromMarks,
  pickProblemAreas,
  summarizeWeakAreas,
  type QuestionOutcome,
  type WeakArea,
} from '@/lib/assessment-weak-areas'
import { hasAnyStoredResponse, mcqResponse } from '@/lib/result-review'
import { GAP_BELOW, SOLID_FROM } from '@/lib/studylab/mastery-latest'
import { alignReviewExplanation } from '@/lib/review-explanation'
import { delexicaliseExplanation } from '@/lib/answer-position'
import { navLabels } from '@/lib/exam-parts'
import type { FigureGroupMeta } from '@/lib/assessment-figure-groups'
import type { QuestionSource } from '@/lib/question-source'
import type { InteractiveAnswer, InteractiveGrade, InteractiveQuestion } from '@/types/interactive'

// ── Question shapes ──────────────────────────────────────────────────────────

/** Every field a stored question may carry, across the three kinds. */
export interface ReviewQuestion {
  id?: number | string
  type?: string
  question?: string
  explanation?: string
  passage?: string
  passage_source?: string
  scenario?: string
  part?: string
  exam_question_id?: string
  diagram_svg?: string
  image_url?: string
  image_alt?: string
  image_credit?: string
  figureGroup?: FigureGroupMeta
  source?: QuestionSource
  topic_label?: string
  /** Multiple choice. */
  options?: string[]
  correct_answer?: number
  /** Written. */
  marks?: number
  marking_criteria?: string[]
  model_answer?: string
  short_answer?: { accepted?: string[] }
  /** Interactive. */
  kind?: string
  [key: string]: unknown
}

export interface CriterionResult {
  criterion: string
  met: boolean
  relevant_quote: string | null
  note: string
}

export interface WrittenGrade {
  marks_awarded: number
  marks_total: number
  criteria_results: CriterionResult[]
  general_feedback: string
}

export type QuestionKind = 'mcq' | 'written' | 'interactive'
/** How a question was marked. `pending`: a written answer still being marked. */
export type MarkStatus = 'right' | 'part' | 'wrong' | 'pending'

export interface ResultsQuestion {
  /** Zero-based position in the paper. */
  index: number
  /** What the student saw on the paper: "4", or "2b" for a part. */
  label: string
  kind: QuestionKind
  /** The area it belongs to (the gap it feeds). */
  topic: string
  marks: number
  /** Marks earned; 0 while pending. */
  earned: number
  status: MarkStatus
  /** Whether the student gave any answer at all. */
  answered: boolean
  /** A written answer with no marking stored (older attempts), and none coming. */
  ungraded: boolean
  q: ReviewQuestion
  mcqAnswer: number | null
  writtenAnswer: string
  writtenGrade: WrittenGrade | null
  interactiveAnswer: InteractiveAnswer | undefined
  interactiveGrade: InteractiveGrade | null
}

/** The Gap Map's own bands (lib/studylab/mastery-latest): solid from 80%, gap under 50%, shaky between. */
export type TileBand = 'solid' | 'shaky' | 'gap' | 'pending'

export interface GapTileModel {
  label: string
  band: TileBand
  /** Marks lost on this topic. */
  lost: number
  /** The chapter (topics.topic_id) and section its questions were tagged with, when they were. */
  topicId: number | null
  subtopicId: number | null
  /** One entry per mark, in paper order: true where it was earned. */
  set: boolean[]
  marks: number
  earned: number
  /** Paper labels of the questions in this topic. */
  questions: string[]
  /** The app's per-question average, 0..100 (lib/assessment-weak-areas). */
  accuracy: number
  /** Under the Gap Map's 50% line. */
  isGap: boolean
  whole: boolean
}

export interface KindTally {
  earned: number
  total: number
}

export interface FeedbackCards {
  well: string[]
  wrong: string[]
  improve: string[]
  /** Lines before any heading, or feedback written with no headings at all. */
  intro: string[]
}

export interface ResultsModel {
  title: string
  subject: string
  /** Short facts under the title: difficulty, question count, marks, date. */
  meta: string[]
  dateLabel: string
  questions: ResultsQuestion[]
  totalMarks: number
  earnedMarks: number
  /** 0..100, or null while written answers are still being marked. */
  percent: number | null
  grade: string | null
  gradeWord: string | null
  /** Written answers are still being marked. */
  pending: boolean
  byKind: Record<QuestionKind, KindTally>
  /** Every topic on the paper, in the order it first appears. */
  tiles: GapTileModel[]
  /** The topics under the Gap Map's 50% line, weakest first. */
  gaps: WeakArea[]
  /** Gap and shaky topics, most marks lost first: what to mend, in order. */
  toMend: GapTileModel[]
  counts: { solid: number; shaky: number; gap: number }
  /** Marks lost, across the whole paper. */
  lostMarks: number
  feedbackText: string
  feedback: FeedbackCards
  feedbackLoading: boolean
  hasResponses: boolean
  assessmentId: string | null
  resultId: string | null
  gapMapHref: string
}

// ── Grades ───────────────────────────────────────────────────────────────────

/** The grade boundaries every results screen uses: at least `min` percent. */
export const GRADE_BOUNDARIES: { grade: string; min: number }[] = [
  { grade: 'A+', min: 90 },
  { grade: 'A', min: 80 },
  { grade: 'B+', min: 70 },
  { grade: 'B', min: 60 },
  { grade: 'C', min: 50 },
  { grade: 'D', min: 0 },
]

export function gradeOf(percent: number): string {
  const p = Number.isFinite(percent) ? percent : 0
  return GRADE_BOUNDARIES.find((b) => p >= b.min)?.grade ?? 'D'
}

const GRADE_WORD: Record<string, string> = {
  'A+': 'Excellent',
  A: 'Excellent',
  'B+': 'Good work',
  B: 'Good work',
  C: 'Getting there',
  D: 'Not there yet',
}

export function gradeWordOf(grade: string | null | undefined): string | null {
  if (!grade) return null
  return GRADE_WORD[grade] ?? null
}

// ── Feedback: the three cards ────────────────────────────────────────────────

type Section = keyof FeedbackCards

function sectionOf(title: string): Section {
  const t = title.toLowerCase()
  if (/did well|strength|went well|good/.test(t)) return 'well'
  if (/how to improve|what to improve|next step|tip|to do next|try next/.test(t)) return 'improve'
  if (/improve|weak|wrong|mistake|focus|missed|lost/.test(t)) return 'wrong'
  return 'intro'
}

function bulletSection(line: string): Section | null {
  if (line.startsWith('✅')) return 'well'
  if (line.startsWith('⚠')) return 'wrong'
  if (line.startsWith('💡')) return 'improve'
  return null
}

/** Strip the bullet's emoji, dash or dot, and stray markdown. */
function cleanLine(line: string): string {
  return line
    .replace(/^(?:✅|⚠️|⚠|💡|[-*•·])\s*/u, '')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .trim()
}

/**
 * Split "How you did" into the three cards. The generator writes three
 * bold headings ("What you did well", "Areas to improve", "How to improve")
 * with ✅ ⚠️ 💡 bullets; a bullet's emoji wins over the heading it sits under.
 */
export function parseFeedbackCards(text: string | null | undefined): FeedbackCards {
  const out: FeedbackCards = { well: [], wrong: [], improve: [], intro: [] }
  let current: Section = 'intro'
  for (const raw of String(text ?? '').split('\n')) {
    const line = raw.trim()
    if (!line) continue
    const heading = line.match(/^\*\*(.+?)\*\*:?$/) ?? line.match(/^#{1,4}\s+(.+)$/)
    if (heading) {
      current = sectionOf(heading[1])
      continue
    }
    const section = bulletSection(line) ?? current
    const clean = cleanLine(line)
    if (clean) out[section].push(clean)
  }
  return out
}

export function hasFeedbackCards(cards: FeedbackCards): boolean {
  return cards.well.length + cards.wrong.length + cards.improve.length > 0
}

/** The stored feedback, whichever shape it was saved in. */
export function normalizeFeedback(feedback: unknown): string {
  if (!feedback) return ''
  if (typeof feedback === 'string') return feedback
  if (typeof feedback === 'object' && 'text' in (feedback as object)) {
    const text = (feedback as { text?: unknown }).text
    if (typeof text === 'string') return text
  }
  return ''
}

// ── Links ────────────────────────────────────────────────────────────────────

/** The Gap Map, opened on this paper's subject and its weakest gap. */
export function gapMapHref(subject: string, focus?: string, assessmentId?: string | null): string {
  const params = new URLSearchParams()
  if (subject) params.set('subject', subject)
  if (focus) params.set('focus', focus)
  if (assessmentId) params.set('assessment', assessmentId)
  const qs = params.toString()
  return `/studylab/gap-map${qs ? `?${qs}` : ''}`
}

// ── Building the model ───────────────────────────────────────────────────────

type Keyed<T> = Record<string | number, T> | null | undefined

function at<T>(map: Keyed<T>, index: number): T | undefined {
  if (!map || typeof map !== 'object') return undefined
  return (map as Record<string, T>)[index] ?? (map as Record<string, T>)[String(index)]
}

function areaLabel(raw: unknown): string {
  return String(raw ?? '').replace(/\s+/g, ' ').trim() || UNLABELLED_AREA
}

function isInteractiveQ(q: ReviewQuestion): boolean {
  return String(q?.type ?? '').toLowerCase() === 'interactive'
}

function isWrittenQ(q: ReviewQuestion): boolean {
  return q?.type === 'longform'
}

function positiveInt(n: unknown, fallback: number): number {
  const v = Number(n)
  return Number.isFinite(v) && v > 0 ? Math.round(v) : fallback
}

export interface ModelInput {
  questions: ReviewQuestion[]
  mcqAnswers?: Keyed<unknown>
  writtenAnswers?: Keyed<string>
  writtenGrades?: Keyed<WrittenGrade>
  interactiveAnswers?: Keyed<InteractiveAnswer>
  /** Already graded on the quiz page; computed here when missing. */
  interactiveGrades?: Keyed<InteractiveGrade>
  title: string
  subject: string
  /** Extra facts for the header, e.g. the difficulty. */
  metaLead?: string[]
  /** ISO date of the attempt. */
  date?: string | null
  /** The score as saved (0..100). Null: not settled yet. Undefined: work it out from the marks. */
  percent?: number | null
  grade?: string | null
  feedback?: string | null
  feedbackLoading?: boolean
  /** Written answers are still being marked. */
  grading?: boolean
  assessmentId?: string | null
  resultId?: string | null
}

function dateLabelOf(iso: string | null | undefined): string {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
}

export function buildResultsModel(input: ModelInput): ResultsModel {
  const questions = Array.isArray(input.questions) ? input.questions.filter((q) => q && typeof q === 'object') : []
  const labels = navLabels(questions as { id?: unknown; part?: string | null; exam_question_id?: string }[])
  const grading = !!input.grading

  const rows: ResultsQuestion[] = questions.map((q, index) => {
    const label = labels[index] || String(index + 1)
    const topic = areaLabel(q.topic_label)
    const base = {
      index,
      label,
      topic,
      q,
      mcqAnswer: null as number | null,
      writtenAnswer: '',
      writtenGrade: null as WrittenGrade | null,
      interactiveAnswer: undefined as InteractiveAnswer | undefined,
      interactiveGrade: null as InteractiveGrade | null,
      ungraded: false,
    }
    if (isWrittenQ(q)) {
      const answer = String(at(input.writtenAnswers, index) ?? '')
      const grade = at(input.writtenGrades, index) ?? null
      const marks = positiveInt(grade?.marks_total ?? q.marks, 1)
      const earned = grade ? Math.max(0, Math.min(marks, Number(grade.marks_awarded) || 0)) : 0
      const pending = !grade && grading
      const status: MarkStatus = pending ? 'pending' : earned >= marks ? 'right' : earned > 0 ? 'part' : 'wrong'
      return {
        ...base,
        kind: 'written',
        marks,
        earned,
        status,
        answered: answer.trim().length > 0,
        ungraded: !grade && !grading,
        writtenAnswer: answer,
        writtenGrade: grade,
      }
    }
    if (isInteractiveQ(q)) {
      const answer = at(input.interactiveAnswers, index)
      const grade =
        at(input.interactiveGrades, index) ?? gradeInteractiveQuestion(q as unknown as InteractiveQuestion, answer)
      const marks = positiveInt(grade?.marks_total ?? q.marks, 1)
      const earned = Math.max(0, Math.min(marks, Number(grade?.marks_awarded) || 0))
      return {
        ...base,
        kind: 'interactive',
        marks,
        earned,
        status: earned >= marks ? 'right' : earned > 0 ? 'part' : 'wrong',
        answered: answer !== undefined && answer !== null,
        interactiveAnswer: answer,
        interactiveGrade: grade,
      }
    }
    const answer = mcqResponse(at(input.mcqAnswers, index))
    const right = answer !== null && answer === Number(q.correct_answer)
    return {
      ...base,
      kind: 'mcq',
      marks: 1,
      earned: right ? 1 : 0,
      status: right ? 'right' : 'wrong',
      answered: answer !== null,
      mcqAnswer: answer,
    }
  })

  // The weak-area rule the Gap Map uses: average credit per question, so a
  // half-marked written answer weighs half rather than counting as a wipeout.
  const outcomes: QuestionOutcome[] = rows.map((r) => ({
    index: r.index,
    label: r.topic,
    credit: r.kind === 'mcq' ? r.earned : creditFromMarks(r.status === 'pending' ? 0 : r.earned, r.marks),
  }))
  const areas = summarizeWeakAreas(outcomes)
  const gaps = pickProblemAreas(areas, GAP_BELOW)
  const accuracyOf = new Map(areas.map((a) => [a.label, a.accuracy]))
  const pendingTopics = new Set(rows.filter((r) => r.status === 'pending').map((r) => r.topic))

  const tileOrder: string[] = []
  const tileRows = new Map<string, ResultsQuestion[]>()
  for (const r of rows) {
    if (!tileRows.has(r.topic)) {
      tileRows.set(r.topic, [])
      tileOrder.push(r.topic)
    }
    tileRows.get(r.topic)!.push(r)
  }
  const tiles: GapTileModel[] = tileOrder.map((label) => {
    const qs = tileRows.get(label)!
    const set: boolean[] = []
    for (const r of qs) for (let m = 0; m < r.marks; m++) set.push(m < r.earned)
    const marks = set.length
    const earned = set.filter(Boolean).length
    const accuracy = accuracyOf.get(label) ?? 0
    const band: TileBand = pendingTopics.has(label) ? 'pending' : accuracy >= SOLID_FROM ? 'solid' : accuracy >= GAP_BELOW ? 'shaky' : 'gap'
    const idOf = (key: 'topic_id' | 'subtopic_id') => {
      for (const r of qs) {
        const n = Number(r.q[key])
        if (Number.isInteger(n) && n > 0) return n
      }
      return null
    }
    return {
      label,
      band,
      lost: qs.filter((r) => r.status !== 'pending').reduce((t, r) => t + r.marks - r.earned, 0),
      topicId: idOf('topic_id'),
      subtopicId: idOf('subtopic_id'),
      set,
      marks,
      earned,
      questions: qs.map((r) => r.label),
      accuracy,
      isGap: band === 'gap',
      whole: earned === marks,
    }
  })
  const toMend = tiles
    .filter((t) => t.band === 'gap' || t.band === 'shaky')
    .sort((a, b) => b.lost - a.lost || a.accuracy - b.accuracy)
  const counts = {
    solid: tiles.filter((t) => t.band === 'solid').length,
    shaky: tiles.filter((t) => t.band === 'shaky').length,
    gap: tiles.filter((t) => t.band === 'gap').length,
  }

  const totalMarks = rows.reduce((t, r) => t + r.marks, 0)
  const earnedMarks = rows.reduce((t, r) => t + r.earned, 0)
  const pending = rows.some((r) => r.status === 'pending')

  let percent: number | null
  if (pending || input.percent === null) percent = null
  else if (typeof input.percent === 'number' && Number.isFinite(input.percent)) percent = Math.max(0, Math.min(100, Math.round(input.percent)))
  else percent = totalMarks > 0 ? Math.round((earnedMarks / totalMarks) * 100) : 0
  const grade = percent === null ? null : input.grade && GRADE_WORD[input.grade] ? input.grade : gradeOf(percent)

  const byKind: Record<QuestionKind, KindTally> = {
    mcq: { earned: 0, total: 0 },
    written: { earned: 0, total: 0 },
    interactive: { earned: 0, total: 0 },
  }
  for (const r of rows) {
    byKind[r.kind].earned += r.earned
    byKind[r.kind].total += r.marks
  }

  const feedbackText = String(input.feedback ?? '')
  const dateLabel = dateLabelOf(input.date)
  const meta = [
    ...(input.metaLead ?? []).filter(Boolean),
    `${rows.length} question${rows.length === 1 ? '' : 's'}`,
    `${totalMarks} mark${totalMarks === 1 ? '' : 's'}`,
    ...(dateLabel ? [dateLabel] : []),
  ]

  return {
    title: input.title || input.subject || 'Your results',
    subject: input.subject,
    meta,
    dateLabel,
    questions: rows,
    totalMarks,
    earnedMarks,
    percent,
    grade,
    gradeWord: gradeWordOf(grade),
    pending,
    byKind,
    tiles,
    gaps,
    toMend,
    counts,
    lostMarks: pending ? rows.filter((r) => r.status !== 'pending').reduce((t, r) => t + r.marks - r.earned, 0) : totalMarks - earnedMarks,
    feedbackText,
    feedback: parseFeedbackCards(feedbackText),
    feedbackLoading: !!input.feedbackLoading,
    hasResponses: hasAnyStoredResponse({
      mcq: (input.mcqAnswers ?? {}) as Record<string, unknown>,
      longform: (input.writtenAnswers ?? {}) as Record<string, unknown>,
      interactive: (input.interactiveAnswers ?? {}) as Record<string, unknown>,
    }),
    assessmentId: input.assessmentId ?? null,
    resultId: input.resultId ?? null,
    gapMapHref: gapMapHref(input.subject, toMend[0]?.label, input.assessmentId),
  }
}

// ── Adapter 1: a saved result, from /api/results/[id] ────────────────────────

/** The `data` of a `/api/results/[id]` response (a `results` row plus its assessment). */
export interface SavedResultData {
  id?: string
  assessment_id?: string | null
  answers?: Record<string, unknown> | null
  longform_grades?: Keyed<WrittenGrade>
  questions_data?: unknown
  score?: number | string | null
  percentage?: number | string | null
  grade?: string | null
  feedback?: unknown
  created_at?: string | null
  assignment_title?: string | null
  assessments?: { subject?: string | null; difficulty?: string | null; questions_data?: unknown } | null
  [key: string]: unknown
}

/** The questions a saved result reviews, keyed explanations made explicit (as the old page did). */
export function savedQuestions(data: SavedResultData): ReviewQuestion[] {
  const raw = data.questions_data ?? data.assessments?.questions_data ?? []
  if (!Array.isArray(raw)) return []
  return raw
    .filter((q) => q && typeof q === 'object')
    .map((q) => alignReviewExplanation(delexicaliseExplanation(q as Record<string, unknown>)) as ReviewQuestion)
}

function capitalise(s: string): string {
  return s ? s[0].toUpperCase() + s.slice(1) : s
}

export function modelFromSavedResult(data: SavedResultData): ResultsModel {
  const answers = (data.answers ?? {}) as Record<string, unknown>
  const nested = typeof answers.mcq === 'object' && answers.mcq !== null
  const subject = String(data.assessments?.subject || 'Assessment')
  const title = String(data.assignment_title || subject)
  const difficulty = String(data.assessments?.difficulty ?? '').trim()
  const stored = Number(data.percentage ?? data.score)
  return buildResultsModel({
    questions: savedQuestions(data),
    // Older attempts stored the multiple-choice answers flat, with no `mcq` key.
    mcqAnswers: (nested ? answers.mcq : answers) as Keyed<unknown>,
    writtenAnswers: (answers.longform ?? {}) as Keyed<string>,
    writtenGrades: data.longform_grades ?? {},
    interactiveAnswers: (answers.interactive ?? {}) as Keyed<InteractiveAnswer>,
    title,
    subject,
    metaLead: [title !== subject ? subject : '', difficulty ? capitalise(difficulty) : ''].filter(Boolean),
    date: data.created_at ?? null,
    percent: Number.isFinite(stored) ? stored : undefined,
    grade: data.grade ?? null,
    feedback: normalizeFeedback(data.feedback) || 'No feedback available.',
    assessmentId: data.assessment_id ?? null,
    resultId: data.id ?? null,
  })
}

// ── Adapter 2: the attempt the quiz page holds right after submitting ────────

export interface QuizAttemptInput {
  assessment: { assessment_id?: string | null; subject: string; topics?: string[] | null; questions: unknown[] }
  /** `results.answers`: the multiple-choice picks, by question index. */
  answers: Keyed<unknown>
  longFormAnswers: Keyed<string>
  longFormGrades: Keyed<WrittenGrade>
  interactiveAnswers: Keyed<InteractiveAnswer>
  interactiveGrades?: Keyed<InteractiveGrade>
  /** `results.score`: null until the written answers are marked. */
  score: number | null
  grade?: string | null
  feedback: string
  /** `isGeneratingFeedback`. */
  feedbackLoading: boolean
  /** `isGradingLongForm`. */
  grading: boolean
  /** `results.completed_at`. */
  completedAt?: string | null
}

/** A short topics line: a handful, then a count, as the old screen did. */
export function topicsLine(topics: readonly string[] | null | undefined): string {
  const list = (topics ?? []).map((t) => String(t).trim()).filter(Boolean)
  if (list.length === 0) return ''
  if (list.length > 4) return `${list.slice(0, 3).join(', ')} and ${list.length - 3} more`
  return list.join(', ')
}

export function modelFromQuizAttempt(input: QuizAttemptInput): ResultsModel {
  const subject = String(input.assessment.subject || 'Assessment')
  const topics = topicsLine(input.assessment.topics)
  return buildResultsModel({
    questions: (input.assessment.questions ?? []) as ReviewQuestion[],
    mcqAnswers: input.answers,
    writtenAnswers: input.longFormAnswers,
    writtenGrades: input.longFormGrades,
    interactiveAnswers: input.interactiveAnswers,
    interactiveGrades: input.interactiveGrades,
    title: subject,
    subject,
    metaLead: topics ? [topics] : [],
    date: input.completedAt ?? new Date().toISOString(),
    // Null while marking; the quiz page settles it once the written answers are back.
    percent: input.grading ? null : input.score,
    grade: input.grade || null,
    feedback: input.feedback,
    feedbackLoading: input.feedbackLoading,
    grading: input.grading,
    assessmentId: input.assessment.assessment_id ?? null,
    resultId: null,
  })
}

// ── What Kana says above the result ─────────────────────────────────────────

/** A part of Kana's line: plain words, or a topic set in bold. */
export type KanaPart = string | { b: string }

/**
 * Kana's one line: what went well, then where the marks went. Specific, never
 * a pep talk (chess.com's coach line, research 2026-12-15).
 */
export function kanaVerdict(model: ResultsModel, audience: 'student' | 'teacher' = 'student'): KanaPart[] {
  const they = audience === 'teacher'
  if (!model.hasResponses) return ['This paper was handed in without answers, so there is nothing to mark yet.']
  if (model.pending) return [they ? 'I’m still marking their written answers. The result fills in as soon as I’m done.' : 'I’m still marking your written answers. Your result fills in as soon as I’m done.']
  if (model.lostMarks === 0) return [they ? 'Full marks. Every topic on this paper is solid.' : 'Full marks. Every topic on this paper is solid, well done.']

  const out: KanaPart[] = []
  // The topic they knew best: full marks, the most marks of those.
  const best = model.tiles.filter((t) => t.whole && t.marks > 0).sort((a, b) => b.marks - a.marks)[0]
  if (best) out.push(they ? 'They got every mark on ' : 'You got every mark on ', { b: best.label }, '. ')

  // Where the marks went: the topic (or the topics, when they tie) that lost the most of them.
  const losing = model.tiles.filter((t) => t.lost > 0).sort((a, b) => b.lost - a.lost || a.accuracy - b.accuracy)
  if (!losing.length) return out.length ? out : ['Nearly there.']
  const top = losing.filter((t) => t.lost === losing[0].lost).slice(0, 3)
  const names: KanaPart[] = []
  top.forEach((t, i) => {
    if (i > 0) names.push(i === top.length - 1 ? ' and ' : ', ')
    names.push({ b: t.label })
  })
  const whose = they ? 'their' : 'your'
  if (losing.length === 1) out.push(`${they ? 'Their' : 'Your'} only lost marks were on `, ...names, '.')
  else if (top.length === 1 && top[0].lost * 2 >= model.lostMarks) out.push(`Most of ${whose} lost marks were on `, ...names, '.')
  else out.push(`${they ? 'They' : 'You'} lost the most marks on `, ...names, '.')
  return out
}

/** Kana's line as plain text (screen readers, tests). */
export function kanaLine(model: ResultsModel, audience: 'student' | 'teacher' = 'student'): string {
  return kanaVerdict(model, audience).map((p) => (typeof p === 'string' ? p : p.b)).join('')
}
